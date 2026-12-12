// Declarações mínimas do Node para o check:hooks (evita instalar @types/node só para conferir dois scripts)
declare module 'fs'
declare module 'path'
declare module 'os'
declare module 'child_process'
declare module 'crypto'
declare const require: (id: string) => any
declare const process: any
declare const __dirname: string
declare const Buffer: any
declare const module: any
