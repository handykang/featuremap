const MAX_CODE = 4095
const BLOCK_SIZE = 255

export function compressIndexes(indexes: Uint8Array, bitsPerIndex: number): Uint8Array[] {
  const clear = 1 << bitsPerIndex
  const end = clear + 1
  const children = new Uint16Array((MAX_CODE + 1) << bitsPerIndex)
  const blocks: Uint8Array[] = []
  let block = new Uint8Array(BLOCK_SIZE + 1)
  let used = 0
  let pending = 0
  let pendingBits = 0
  let codeBits = bitsPerIndex + 1
  let nextCode = end + 1

  const closeBlock = () => {
    if (used === 0) return
    block[0] = used
    blocks.push(block.subarray(0, used + 1))
    block = new Uint8Array(BLOCK_SIZE + 1)
    used = 0
  }
  const pushByte = (byte: number) => {
    used += 1
    block[used] = byte
    if (used === BLOCK_SIZE) closeBlock()
  }
  const write = (code: number) => {
    pending |= code << pendingBits
    pendingBits += codeBits
    while (pendingBits >= 8) {
      pushByte(pending & 0xff)
      pending >>>= 8
      pendingBits -= 8
    }
  }

  write(clear)
  let prefix = indexes[0] ?? 0
  for (let at = 1; at < indexes.length; at += 1) {
    const index = indexes[at]!
    const key = (prefix << bitsPerIndex) | index
    const known = children[key]!
    if (known > 0) {
      prefix = known
      continue
    }
    write(prefix)
    if (nextCode > MAX_CODE) {
      write(clear)
      children.fill(0)
      codeBits = bitsPerIndex + 1
      nextCode = end + 1
    } else {
      if (nextCode >= 1 << codeBits) codeBits += 1
      children[key] = nextCode
      nextCode += 1
    }
    prefix = index
  }
  write(prefix)
  if (nextCode >= 1 << codeBits && codeBits < 12) codeBits += 1
  write(end)
  if (pendingBits > 0) pushByte(pending & 0xff)
  closeBlock()
  return blocks
}
