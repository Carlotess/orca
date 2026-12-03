// Neither package ships its own types; this covers only the sync API bot-set-picture-crop.ts uses.
declare module 'pngjs' {
  export class PNG {
    constructor(options?: { width?: number; height?: number })
    width: number
    height: number
    data: Buffer
    static sync: {
      read(buffer: Buffer): PNG
      write(png: PNG): Buffer
    }
  }
}

declare module 'jpeg-js' {
  export function decode(
    jpegData: Uint8Array,
    options?: { useTArray?: boolean }
  ): { width: number; height: number; data: Uint8Array }
}
