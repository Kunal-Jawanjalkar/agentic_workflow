import { Outlet, useMatch } from 'react-router-dom'

import { appShellHeaderClassName } from '@/components/app/app-shell-layout'
import { AppNavSidebar } from '@/components/app/AppNavSidebar'
import { HeaderAccountActions } from '@/components/app/HeaderAccountActions'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { cn } from '@/lib/utils'

export function AppLayout() {
  const isWorkflowEditor = Boolean(useMatch('/workflows/:workflowId'))

  return (
    <SidebarProvider>
      <AppNavSidebar />
      <SidebarInset className="flex min-h-svh flex-col bg-background">
        <header
          className={cn(
            appShellHeaderClassName,
            'justify-between gap-3 px-4 md:px-6',
            isWorkflowEditor && 'md:hidden',
          )}
        >
          <SidebarTrigger className="text-muted-foreground md:hidden" />
          <HeaderAccountActions className="ml-auto" />
        </header>
        <main className="relative min-h-0 flex-1 overflow-auto">
          <Outlet />
        </main>
      </SidebarInset>
    </SidebarProvider>
  )
}
