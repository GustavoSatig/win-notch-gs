import { createContext } from 'react'
import type { SettingsPage } from '../lib/settings-pages'

/** Páginas dos Ajustes que não existem nesta máquina (com as filhas das escondidas): as abas delas não aparecem */
export const SettingsHiddenContext = createContext<SettingsPage[]>([])
