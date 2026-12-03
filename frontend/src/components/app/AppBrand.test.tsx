import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import { LoginPage } from '@/features/auth/LoginPage'
import { RegisterPage } from '@/features/auth/RegisterPage'
import { ThemeProvider } from '@/providers/ThemeProvider'
import { createTestQueryClient } from '@/test/test-utils'

import { AppBrand } from './AppBrand'

describe('AppBrand', () => {
  it('links to home with light, dark, and collapsed single icon logos', () => {
    render(
      <MemoryRouter>
        <AppBrand />
      </MemoryRouter>,
    )

    const link = screen.getByRole('link', { name: /handsoff/i })
    expect(link).toHaveAttribute('href', '/')

    const logos = screen.getAllByAltText('Handsoff')
    expect(logos).toHaveLength(3)
    expect(logos[0]?.parentElement).toHaveClass('group-data-[collapsible=icon]:hidden')
    expect(logos[0]).toHaveClass('dark:hidden')
    expect(logos[1]).toHaveClass('hidden', 'dark:block')
    expect(logos[2]).toHaveClass('hidden', 'group-data-[collapsible=icon]:block')
  })
})

describe('Auth pages brand logo', () => {
  it('renders light and dark logos on LoginPage and RegisterPage', () => {
    const queryClient = createTestQueryClient()

    const { unmount } = render(
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <LoginPage />
          </MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>,
    )

    expect(screen.getAllByAltText('Handsoff')).toHaveLength(2)
    unmount()

    render(
      <ThemeProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter>
            <RegisterPage />
          </MemoryRouter>
        </QueryClientProvider>
      </ThemeProvider>,
    )

    expect(screen.getAllByAltText('Handsoff')).toHaveLength(2)
  })
})
