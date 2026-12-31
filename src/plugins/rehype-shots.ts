import { h } from 'hastscript'
import type { Root, RootContent } from 'hast'
import shots from '../data/shots.json'

// 只识别整段独占、没有图注且已生成预览的原 GIF。保留链接、混排与其它图片的原语义。
function shotOf(node: RootContent) {
  if (node.type !== 'element' || node.tagName !== 'p' || node.children.length !== 1) return
  const figure = node.children[0]
  if (figure.type !== 'element' || figure.tagName !== 'figure' || figure.children.length !== 1) return
  const image = figure.children[0]
  if (image.type !== 'element' || image.tagName !== 'img') return
  const src = String(image.properties.src)
  const id = /^\/gifs\/([\w-]+)\.gif$/.exec(src)?.[1]
  const alt = image.properties.alt
  if (!id || !Object.hasOwn(shots, id) || !alt) return
  return { src, alt:String(alt), path:'/shots/'+id, ...shots[id as keyof typeof shots] }
}

type Shot = NonNullable<ReturnType<typeof shotOf>>
const number = (n:number) => String(n+1).padStart(2, '0')

function reel(group: Shot[]) {
  const strip = h('div.shot-strip', {hidden:true, dataPagefindIgnore:true}, group.map(({alt,path},i) =>
    h('button', {type:'button',ariaLabel:number(i)+' · '+alt, ariaPressed:String(i===0)}, [
      h('img', {src:path+'.webp', alt:'', width:144, height:81, loading:'lazy', decoding:'async'}),
      h('span', number(i)),
    ])))
  const panels = group.map(({src,path,alt,width,height,ms},i) =>
    h('div.shot-panel', [
      h('div.shot-screen', [
        h('video', {width, height, controls:true, muted:true, playsInline:true, preload:'none',
          src:path+'.mp4', poster:path+'.webp', ariaLabel:alt}, [h('a',{href:src},alt)]),
        h('button.shot-play', {type:'button', hidden:true}),
      ]),
      h('div.shot-status', {role:'status', dataPagefindIgnore:true}),
      h('div.shot-caption', [
        h('span.shot-time', {dataPagefindIgnore:true}, number(i)+' / '+(ms/1000).toFixed(2)+' s'),
        h('span', alt),
        h('a.shot-original', {href:src, dataCaption:alt, dataNoSwup:true, dataPagefindIgnore:true}, 'GIF ↗'),
      ]),
    ]))
  return h('div.shot-reel', group.length > 1 ? [...panels, strip] : panels)
}

export function rehypeShots() {
  return (tree: Root) => {
    const result: RootContent[] = []
    let group: Shot[] = []
    for (const node of tree.children) {
      const shot = shotOf(node)
      if (shot) {
        group.push(shot)
        continue
      }
      if (group.length) {
        if (node.type === 'text' && !node.value.trim()) continue
        result.push(reel(group))
        group = []
      }
      result.push(node)
    }
    if (group.length) result.push(reel(group))
    tree.children = result
  }
}
