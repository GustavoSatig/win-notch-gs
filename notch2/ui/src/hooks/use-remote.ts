import { createContext, useContext } from 'react'

// A interface está rodando no celular (PhoneNotch)? Cartões e abas usam para esconder o que só faz sentido no PC
// (trazer janela para a frente, hover, atalhos) e para trocar o que o botão faz
export const RemoteContext = createContext(false)

export function useRemote(): boolean {
  return useContext(RemoteContext)
}
