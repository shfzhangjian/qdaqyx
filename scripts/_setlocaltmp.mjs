// 解决 Windows 本机 %TEMP% ACL 缺当前用户完全控制项，导致 esbuild 构建末尾清理临时文件报 Access is denied 的问题
// 把 TMP/TEMP/TMPDIR 重定向到工程内 .localtmp，再交给后续 vite 进程继承
import { resolve } from 'node:path'
import { mkdirSync, existsSync } from 'node:fs'

const localtmp = resolve(import.meta.dirname, '..', '.localtmp')
if (!existsSync(localtmp)) mkdirSync(localtmp, { recursive: true })

process.env.TMP = localtmp
process.env.TEMP = localtmp
process.env.TMPDIR = localtmp
