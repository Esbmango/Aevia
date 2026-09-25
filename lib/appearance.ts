/** Presentation-only mapping: saved preferences are never migrated or overwritten. */
export function accentForTheme(accent:string,theme:'light'|'dark'){
 if(['#dafa68','#205fdf','#6a8cff'].includes(accent.toLowerCase()))return 'var(--aetiva-cobalt)';
 const rgb=accent.slice(1).match(/../g)!.map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 const luminance=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
 // Keep custom hue while giving light-on-light/dark-on-dark controls legible contrast.
 if(theme==='light'&&luminance>.16||theme==='dark'&&luminance<.2)return `color-mix(in srgb, ${accent} 35%, var(--foreground))`;
 return accent;
}
