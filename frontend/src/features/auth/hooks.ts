import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  authQueryKeys,
  fetchCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
} from '@/features/auth/api'
import { clearAuthSession, getStoredUser } from '@/lib/auth-storage'
import type { LoginResponse, UserPublic } from '@/types/auth'
import type { LoginFormValues, RegisterFormValues } from '@/features/auth/schemas'

export function useCurrentUser() {
  return useQuery<UserPublic | null>({
    queryKey: authQueryKeys.me,
    queryFn: fetchCurrentUser,
    retry: false,
    initialData: () => getStoredUser() ?? undefined,
  })
}

export function useLoginMutation() {
  const queryClient = useQueryClient()

  return useMutation<LoginResponse, Error, LoginFormValues>({
    mutationFn: (values) => loginUser(values),
    onSuccess: (data) => {
      queryClient.setQueryData(authQueryKeys.me, data.user)
    },
  })
}

export function useLogoutMutation() {
  const queryClient = useQueryClient()

  return useMutation<void, Error, void>({
    mutationFn: () => logoutUser(),
    onSuccess: () => {
      clearAuthSession()
      queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== 'auth',
      })
      queryClient.setQueryData(authQueryKeys.me, null)
    },
  })
}

export function useRegisterMutation() {
  return useMutation<UserPublic, Error, RegisterFormValues>({
    mutationFn: (values) =>
      registerUser({
        email: values.email,
        password: values.password,
        first_name: values.first_name,
        last_name: values.last_name,
      }),
  })
}
