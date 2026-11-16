"""Interactive Mac Keychain setup. No secret arguments, files, clipboard reads or printed values."""
import argparse
import ctypes as c
import getpass
import json
import re
import sys


def store(name, payload):
    if sys.platform != "darwin":
        raise RuntimeError("macOS Keychain required; no plaintext fallback")
    cf = c.CDLL("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
    sec = c.CDLL("/System/Library/Frameworks/Security.framework/Security")
    cf.CFStringCreateWithCString.argtypes = [c.c_void_p, c.c_char_p, c.c_uint32]
    cf.CFStringCreateWithCString.restype = c.c_void_p
    cf.CFDataCreate.argtypes = [c.c_void_p, c.c_void_p, c.c_long]
    cf.CFDataCreate.restype = c.c_void_p
    cf.CFDictionaryCreate.argtypes = [c.c_void_p, c.POINTER(c.c_void_p), c.POINTER(c.c_void_p), c.c_long, c.c_void_p, c.c_void_p]
    cf.CFDictionaryCreate.restype = c.c_void_p
    cf.CFRelease.argtypes = [c.c_void_p]
    sec.SecItemAdd.argtypes = [c.c_void_p, c.c_void_p]
    sec.SecItemAdd.restype = c.c_int
    symbol = lambda key: c.c_void_p.in_dll(sec, key).value
    string = lambda value: cf.CFStringCreateWithCString(None, value.encode(), 0x08000100)
    service, account = string("app.aetiva.integration"), string(name)
    raw = json.dumps(payload).encode()
    buf = c.create_string_buffer(raw)
    data = cf.CFDataCreate(None, buf, len(raw))
    keys = (c.c_void_p * 5)(*[symbol(k) for k in ["kSecClass", "kSecAttrService", "kSecAttrAccount", "kSecValueData", "kSecAttrAccessible"]])
    values = (c.c_void_p * 5)(symbol("kSecClassGenericPassword"), service, account, data, symbol("kSecAttrAccessibleWhenUnlockedThisDeviceOnly"))
    query = cf.CFDictionaryCreate(None, keys, values, 5, None, None)
    try:
        status = sec.SecItemAdd(query, None)
        if status == -25299:
            raise RuntimeError("Entry exists; no existing credential was replaced. Use a new entry name for rotation.")
        if status:
            raise RuntimeError("Keychain refused storage (OSStatus %d)" % status)
    finally:
        for value in (query, service, account, data):
            cf.CFRelease(value)


def main():
    parser = argparse.ArgumentParser(description="Save an AETIVA credential in Mac Keychain using hidden prompts")
    parser.add_argument("--name", required=True, help="Nonsecret Keychain entry label")
    parser.add_argument("--include-aetiva-token", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch(r"[a-zA-Z0-9._-]{1,80}", args.name) or not sys.stdin.isatty():
        raise RuntimeError("Use an interactive terminal and a safe entry name")
    client_id = getpass.getpass("Cloudflare Client ID (hidden): ").strip()
    client_secret = getpass.getpass("Cloudflare Client Secret (hidden): ").strip()
    if not (10 <= len(client_id) <= 256 and re.fullmatch(r"[A-Za-z0-9._-]+", client_id)) or not re.fullmatch(r"(?:cfast_[A-Za-z0-9]{48}|[a-fA-F0-9]{64})", client_secret):
        raise RuntimeError("Credential format invalid; nothing stored")
    value = {"serviceAuth": {"clientId": client_id, "clientSecret": client_secret}}
    if args.include_aetiva_token:
        token = getpass.getpass("Owner-issued AETIVA token (hidden): ").strip()
        if not re.fullmatch(r"(?:aetiva_ct1\.[a-f0-9-]{36}|aetiva_at2\.i2_[a-f0-9-]{36})\.[A-Za-z0-9_-]{43}", token):
            raise RuntimeError("AETIVA token format invalid; nothing stored")
        value["token"] = token
    store(args.name, value)
    print("Saved to Mac Keychain. No secret values were printed or written to files.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, KeyboardInterrupt) as error:
        print(str(error) if isinstance(error, RuntimeError) else "Cancelled; no automatic retry", file=sys.stderr)
        sys.exit(1)
