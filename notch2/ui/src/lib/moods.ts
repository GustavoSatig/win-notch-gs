// Humores do Neko: cada um tem cor própria, usada também no brilho da borda do notch
export type Mood = 'idle' | 'working' | 'waiting' | 'done' | 'sleepy' | 'tired' | 'limit'

export const MOODS: Record<Mood, { label: string; color: string }> = {
  idle: { label: 'De boa', color: '#8B7CFF' },
  working: { label: 'Focado', color: '#F5A524' },
  waiting: { label: 'Curioso', color: '#38BDF8' },
  done: { label: 'Feliz', color: '#34D399' },
  sleepy: { label: 'Com sono', color: '#7C8AA5' },
  tired: { label: 'Cansado', color: '#FB923C' }, // perto do limite de uso do Claude
  limit: { label: 'Bravo', color: '#F87171' }, // acabou o limite de uso do Claude
}

export const MOOD_ORDER: Mood[] = ['idle', 'working', 'waiting', 'done', 'sleepy', 'tired', 'limit']
