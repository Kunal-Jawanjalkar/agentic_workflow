import { NavLink } from 'react-router-dom'

import fullLogoDark from '@/assets/handsoff-full-logo-dark.png'
import fullLogoLight from '@/assets/handsoff-full-logo-light.png'
import logoMark from '@/assets/logo.png'
import { cn } from '@/lib/utils'

type BrandLogoProps = {
  className?: string
}

export function BrandLogo({ className }: BrandLogoProps) {
  return (
    <>
      <img
        src={fullLogoLight}
        alt="Handsoff"
        className={cn('h-7 w-auto object-contain dark:hidden', className)}
      />
      <img
        src={fullLogoDark}
        alt="Handsoff"
        className={cn('hidden h-7 w-auto object-contain dark:block', className)}
      />
    </>
  )
}

type AppBrandProps = {
  className?: string
}

export function AppBrand({ className }: AppBrandProps) {
  return (
    <NavLink
      to="/"
      title="Handsoff"
      aria-label="Handsoff"
      className={cn(
        'flex min-w-0 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
        'group-data-[collapsible=icon]:justify-center',
        className,
      )}
    >
      <span className="flex items-center group-data-[collapsible=icon]:hidden">
        <BrandLogo />
      </span>
      <img
        src={logoMark}
        alt="Handsoff"
        className="hidden size-8 shrink-0 rounded-lg object-contain group-data-[collapsible=icon]:block"
      />
    </NavLink>
  )
}
