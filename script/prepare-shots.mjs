// 仅在更新原始 GIF 后手动运行。正式构建不需要 FFmpeg。
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

const ids = ['roofrack-01', 'roofrack-02', 'roofrack-03', 'roofrack-04', 'suitcase-practice']
const shots = {}
mkdirSync('public/shots', { recursive:true })
for (const id of ids) {
  const gif = 'public/gifs/' + id + '.gif'
  const { width, height, pages, delay } = await sharp(gif).metadata()
  if (!pages || !delay || delay.length !== pages) throw Error('无法读取帧时长 ' + gif)
  const ms = delay.reduce((sum,n) => sum+n, 0)
  const hash = createHash('sha256').update(readFileSync(gif)).digest('hex')
  const dest = 'public/shots/' + id
  execFileSync('ffmpeg', [
    '-v','error','-y','-i',gif,'-map_metadata','-1','-an',
    '-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2:0:0:color=black,format=yuv420p',
    '-fps_mode','vfr','-c:v','libx264','-preset','slow','-crf','21','-movflags','+faststart','-threads','2',dest+'.mp4',
  ])
  await sharp(gif,{page: Math.floor(pages/2)}).webp({quality:83}).toFile(dest+'.webp')
  shots[id] = { hash, width, height, ms }
}
writeFileSync('src/data/shots.json', JSON.stringify(shots,null,2)+'\n')
