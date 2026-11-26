'use client';
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarMenu,
  SidebarMenuItem,
  useSidebar,
  SidebarMenuButton
} from '@/components/ui/sidebar';
import {Brand} from '@/components/brand';
import {primaryNav, lifeViews} from './navigation';
import {Plus, Pencil, Settings} from 'lucide-react';
import {Button} from '@/components/ui/button';
import type {HomeScope} from './types';

function NavButton({active, onClick, children}: {active: boolean; onClick: () => void; children: React.ReactNode}) {
  const {setOpenMobile} = useSidebar();
  return (
    <SidebarMenuButton
      isActive={active}
      onClick={() => {
        onClick();
        setOpenMobile(false);
      }}
    >
      {children}
    </SidebarMenuButton>
  );
}

export function AppSidebar({
  view,
  go,
  setQuick,
  loaded,
  setMottoOpen,
  state
}: Pick<HomeScope, 'view' | 'go' | 'setQuick' | 'loaded' | 'setMottoOpen' | 'state'>) {
  return (
    <Sidebar>
      <SidebarHeader>
        <div className="brand">
          <Brand />
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarMenu>
          {primaryNav.map(([name, , Icon], index) => (
            <SidebarMenuItem key={name}>
              <NavButton
                active={
                  name === view ||
                  (name === 'Timeline' && ['Calendar', 'Time'].includes(view)) ||
                  (name === 'Life' && lifeViews.includes(view)) ||
                  (name === 'Today' && view === 'To-Do')
                }
                onClick={() => go(name)}
              >
                <span className="nav-index" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <Icon />
                <span>{name}</span>
              </NavButton>
            </SidebarMenuItem>
          ))}
          <SidebarMenuItem>
            <NavButton active={false} onClick={() => setQuick(true)}>
              <span className="nav-index">＋</span>
              <Plus />
              <span>快速新增</span>
            </NavButton>
          </SidebarMenuItem>
        </SidebarMenu>
        <div className="sidebar-life-line" aria-hidden="true">
          <i />
          <span>PAST</span>
          <b />
          <span>YOU ARE HERE</span>
          <i />
          <span>AHEAD</span>
        </div>
        <div className="side-note">
          <p className="eyebrow">个人标语</p>
          <button disabled={!loaded} onClick={() => setMottoOpen(true)} aria-label="编辑个人标语及历史">
            <span>{state.identity.motto || '写下此刻相信的话。'}</span>
            <Pencil size={13} />
          </button>
          <Button variant="ghost" onClick={() => go('Settings')}>
            <Settings size={14} />
            偏好设置
          </Button>
        </div>
      </SidebarContent>
    </Sidebar>
  );
}
