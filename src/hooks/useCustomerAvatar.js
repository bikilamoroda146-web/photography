import { useEffect, useState } from 'react'
import { getProfile } from '../services/customerProfileService'

export function useCustomerAvatar(email) {
  const [avatar, setAvatar] = useState({ src: '', error: '' })

  useEffect(() => {
    let active = true

    async function refresh() {
      if (!email) {
        setAvatar({ src: '', error: '' })
        return
      }
      try {
        const response = await getProfile()
        if (!active) return
        setAvatar({ src: response.profile?.avatarUrl || '', error: '' })
      } catch (error) {
        if (active) {
          setAvatar({ src: '', error: error.message || 'The profile image could not be loaded.' })
        }
      }
    }

    refresh()
    return () => { active = false }
  }, [email])

  return avatar
}
