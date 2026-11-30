import {
  BookOpen,
  CheckSquare,
  Home,
  KeyRound,
  Play,
  Settings,
  Workflow,
  Wrench,
} from 'lucide-react'
import { NavLink, useMatch } from 'react-router-dom'

import { appShellHeaderClassName } from '@/components/app/app-shell-layout'
import { AppBrand } from '@/components/app/AppBrand'
import { usePendingApprovalsCount } from '@/features/approvals/hooks'
import { cn } from '@/lib/utils'
import { SidebarCollapseToggle } from '@/components/app/SidebarCollapseToggle'
import { ThemeToggle } from '@/components/app/ThemeToggle'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar'

const mainNav = [
  { title: 'Home', to: '/', icon: Home, end: true },
  { title: 'Workflows', to: '/workflows', icon: Workflow, end: false },
  { title: 'Runs', to: '/runs', icon: Play, end: false },
  {
    title: 'Approvals',
    to: '/approvals',
    icon: CheckSquare,
    end: false,
  },
  // { title: 'Evals', to: '/evals', icon: FlaskConical, end: false },
  { title: 'Tools', to: '/tools', icon: Wrench, end: false },
  { title: 'Knowledge', to: '/knowledge', icon: BookOpen, end: false },
  { title: 'Credentials', to: '/credentials', icon: KeyRound, end: false },
] as const

type NavItemConfig = (typeof mainNav)[number]

function NavItem({ item, badge }: { item: NavItemConfig; badge?: number }) {
  const match = useMatch({ path: item.to, end: item.end })

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={Boolean(match)}
        tooltip={item.title}
        render={<NavLink to={item.to} end={item.end} />}
      >
        <item.icon className="size-4" />
        <span>{item.title}</span>
      </SidebarMenuButton>
      {badge && badge > 0 ? (
        <SidebarMenuBadge className="bg-amber-500 text-black">{badge}</SidebarMenuBadge>
      ) : null}
    </SidebarMenuItem>
  )
}

function SettingsNavItem() {
  const match = useMatch({ path: '/settings', end: true })

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={Boolean(match)}
        tooltip="Settings"
        render={<NavLink to="/settings" />}
      >
        <Settings className="size-4" />
        <span>Settings</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

export function AppNavSidebar() {
  const pendingApprovals = usePendingApprovalsCount()

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader
        className={cn(
          appShellHeaderClassName,
          'flex-row gap-2 px-2 py-0',
        )}
      >
        <div className="flex min-w-0 flex-1 items-center px-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <AppBrand />
        </div>
        <SidebarCollapseToggle className="shrink-0 group-data-[collapsible=icon]:hidden" />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {mainNav.map((item) => (
                <NavItem
                  key={item.to}
                  item={item}
                  badge={item.to === '/approvals' ? pendingApprovals : undefined}
                />
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-2 overflow-visible border-t border-border/60 p-2">
        <div className="px-1 group-data-[collapsible=icon]:hidden">
          <ThemeToggle className="w-full" menuPlacement="top" />
        </div>
        <div className="hidden w-full justify-center group-data-[collapsible=icon]:flex">
          <ThemeToggle iconOnly menuPlacement="top" menuAlign="expand" />
        </div>
        <SidebarMenu>
          <SettingsNavItem />
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
