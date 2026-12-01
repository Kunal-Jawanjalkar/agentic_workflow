import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { authQueryKeys } from '@/features/auth/api'
import * as authApi from '@/features/auth/api'
import * as authStorage from '@/lib/auth-storage'
import { createQueryWrapper, createTestQueryClient } from '@/test/test-utils'

import { HeaderAccountActions } from './HeaderAccountActions'

vi.mock('@/features/auth/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/auth/api')>()
  return {
    ...actual,
    logoutUser: vi.fn(),
    fetchCurrentUser: vi.fn(),
  }
})

describe('HeaderAccountActions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
  })

  it('displays the current user and logs out cleanly back to /login', async () => {
    const user = userEvent.setup()
    const currentUser = {
      id: 'user-1',
      email: 'alex@example.com',
      first_name: 'Alex',
      last_name: 'Rivera',
      created_at: '2026-11-30T10:00:00.000Z',
    }
    authStorage.setAuthSession(currentUser)
    vi.mocked(authApi.fetchCurrentUser).mockResolvedValue(currentUser)
    vi.mocked(authApi.logoutUser).mockResolvedValue(undefined)

    const queryClient = createTestQueryClient()
    queryClient.setQueryData(authQueryKeys.me, currentUser)
    queryClient.setQueryData(['workflows', 'list'], [{ id: 'wf-1' }])
    const Wrapper = createQueryWrapper(queryClient)

    render(
      <Wrapper>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<HeaderAccountActions />} />
            <Route path="/login" element={<div>Login screen</div>} />
          </Routes>
        </MemoryRouter>
      </Wrapper>,
    )

    expect(screen.getByText('Alex Rivera')).toBeInTheDocument()
    expect(screen.getByText('alex@example.com')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Log out' }))

    expect(authApi.logoutUser).toHaveBeenCalledTimes(1)
    expect(await screen.findByText('Login screen')).toBeInTheDocument()
    expect(authStorage.getStoredUser()).toBeNull()
    expect(queryClient.getQueryData(authQueryKeys.me)).toBeNull()
    expect(queryClient.getQueryData(['workflows', 'list'])).toBeUndefined()
  })

  it('shows an error if logout fails without clearing the session', async () => {
    const user = userEvent.setup()
    const currentUser = {
      id: 'user-1',
      email: 'alex@example.com',
      first_name: 'Alex',
      last_name: 'Rivera',
      created_at: '2026-11-30T10:00:00.000Z',
    }
    authStorage.setAuthSession(currentUser)
    vi.mocked(authApi.logoutUser).mockRejectedValue(new Error('Network error'))

    const queryClient = createTestQueryClient()
    queryClient.setQueryData(authQueryKeys.me, currentUser)
    const Wrapper = createQueryWrapper(queryClient)

    render(
      <Wrapper>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<HeaderAccountActions />} />
            <Route path="/login" element={<div>Login screen</div>} />
          </Routes>
        </MemoryRouter>
      </Wrapper>,
    )

    await user.click(screen.getByRole('button', { name: 'Log out' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not log out')
    expect(authStorage.getStoredUser()).toEqual(currentUser)
  })
})
