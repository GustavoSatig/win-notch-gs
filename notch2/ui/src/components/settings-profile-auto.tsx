import type { ProfilesState } from '../lib/profile-set'

export interface SettingsProfileAutoProps {
  profiles: ProfilesState
}

// Perfis › Trocar sozinho (parte 3). A página só monta isto com a capacidade profilesAuto e com algum perfil criado
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function SettingsProfileAuto(_props: SettingsProfileAutoProps) {
  return null
}
