import { LogOut } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { useCurrentUser, useLogoutMutation } from '@/features/auth/hooks'
import { cn } from '@/lib/utils'
import type { UserPublic } from '@/types/auth'

function formatDisplayName(user: UserPublic): string {
  const fullName = `${user.first_name} ${user.last_name}`.trim()
  return fullName || user.email
}

function formatInitials(user: UserPublic): string {
  const first = user.first_name?.trim().charAt(0) ?? ''
  const last = user.last_name?.trim().charAt(0) ?? ''
  const combined = `${first}${last}`.toUpperCase()
  if (combined.length > 0) {
    return combined
  }
  return user.email.slice(0, 2).toUpperCase()
}

type HeaderAccountActionsProps = {
  compact?: boolean
  className?: string
}

export function HeaderAccountActions({
  compact = false,
  className,
}: HeaderAccountActionsProps) {
  const navigate = useNavigate()
  const { data: user } = useCurrentUser()
  const logoutMutation = useLogoutMutation()

  const handleLogout = async () => {
    try {
      await logoutMutation.mutateAsync()
      navigate('/login', { replace: true })
    } catch {
      // Surface inline via logoutMutation.isError below
    }
  }

  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      {logoutMutation.isError ? (
        <span role="alert" className="text-xs text-destructive">
          Could not log out
        </span>
      ) : null}
      {user ? (
        <div
          className={cn(
            'items-center gap-2 text-sm',
            compact ? 'hidden lg:flex' : 'hidden sm:flex',
          )}
          title={user.email}
        >
          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground"
          >
            {formatInitials(user)}
          </span>
          <div className="min-w-0 leading-tight">
            <p className="max-w-[160px] truncate text-xs font-medium text-foreground">
              {formatDisplayName(user)}
            </p>
            {!compact && user.first_name ? (
              <p className="max-w-[160px] truncate text-[11px] text-muted-foreground">
                {user.email}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => void handleLogout()}
        disabled={logoutMutation.isPending}
        aria-label="Log out"
        className="gap-1.5"
      >
        <LogOut className="size-3.5" aria-hidden />
        <span className={compact ? 'max-md:sr-only' : undefined}>
          {logoutMutation.isPending ? 'Logging out…' : 'Log out'}
        </span>
      </Button>
    </div>
  )
}
