// 每项依次为图片文件名（省略 .jpg）、中文标签和英文标签。
export const sets = {
  '04-35': [
    ['cover','封面','Cover'], ['01','静帧 01','Still 01'], ['02','静帧 02','Still 02'],
    ['03','静帧 03','Still 03'], ['04','静帧 04','Still 04'],
  ],
  'daily-04': [['cover','正面斜视','Front angle'], ['01','俯视','Top view']],
  '01-09': [['cover','总板','Board'], ['01','图 4.2 · 方案二','Fig. 4.2 · Sketch 2'], ['02','图 4.6 · 方案六','Fig. 4.6 · Sketch 6']],
  'power-wallet': [
    ['cover','成品','Final'], ['01','三视图','Views'], ['03','支架','Stand'], ['07','桌面','Desk'], ['10','灰模','Clay'],
  ],
  '02-19': [['cover','分解','Exploded'],['01','外观','Exterior'],['05','镜片组','Elements']],
  '02-15': [['cover','茶山','Hills'],['01','起雾','Mist'],['06','侧面','Side'],['03','结构','Structure']],
  '02-17': [['cover','整灯','Assembly'],['03','分解','Parts'],['04','俯视','Top'],['05','灯头','Lamp'],['02','灰模','Clay']],
  '04-40': [['cover','全景','Scene'],['01','暗场','Dark'],['02','侧面','Side'],['03','亮场','Light']],
  'roof-rack': [['cover','合成','Composite'],['02','车顶','Roof'],['03','俯视','Top'],['06','连接','Mount'],['10','整车','Truck']],
}

export type ProjectId = keyof typeof sets

export function isViewSet(id: string): id is ProjectId {
  return Object.hasOwn(sets, id)
}

type Note = [title: string, question: string, observation: string]
export const notes: Record<ProjectId, { zh: Note, en: Note }> = {
  '04-35': {
    zh: ['电泳线产线动画', '三台龙门行车如何接力？', '连续推轨镜头跟随工件移动。对照静帧，沿着轨道看工件何时入槽，再看画面上方的工序和时间。'],
    en: ['Electrocoating line', 'How do three gantry cranes hand off a load?', 'A tracking shot follows the workpiece. Compare the stills to see where it enters the bath, then check the process and time above the line.'],
  },
  'daily-04': {
    zh: ['球形桨叶飞行器', '桨叶怎样围绕球形机身展开？', '斜看机身，橙色警示标识和起落架勾出上下方向。换到俯视，四片弧形桨叶围着中央镜头和传感器环展开。'],
    en: ['Spherical rotorcraft', 'How do the blades wrap around the body?', 'The orange markings and landing gear orient the front view. From above, four curved blades surround the central lens and sensor ring.'],
  },
  '01-09': {
    zh: ['书式白酒包装', '取出酒瓶后，包装盒还能怎样使用？', '将两张草图与总板对照。扁形玻璃瓶嵌在书式盒体里，取出后，盒子仍可像书一样立在架上，露出带有主题图形的书背。'],
    en: ['Book-shaped liquor box', 'What stays on the shelf after the bottle is removed?', 'Compare the two sketches with the board. The flat glass bottle fits inside a book-shaped box that can stand on its own, with the illustrated spine facing out.'],
  },
  'power-wallet': {
    zh: ['磁吸充电宝卡包', '怎样看清卡包的厚度和边缘？', '单看正面很难判断。切到三视图看侧边的厚度，再对照灰模和成品，看看缝线与皮革纹理怎样改变边缘的观感。'],
    en: ['Magnetic power bank wallet', 'Which view best shows the thickness of the wallet?', 'The side view reveals thickness that the front hides. Compare the clay model with the final render to see how stitching and grain change the edges.'],
  },
  '02-19': {
    zh: ['相机镜头爆炸图', '怎样展示镜筒里看不见的镜片？', '外观图保留镜头的整体比例。沿光轴拉开零件，镜片之间的间隔被放大，装配次序也更容易读懂。'],
    en: ['Camera lens', 'How can we see inside the barrel?', 'The exterior view preserves the proportions. Spreading the parts along the optical axis exaggerates the gaps to make the assembly order clear.'],
  },
  '02-15': {
    zh: ['茶艺香薰机', '雾气升起后，山形还能看清吗？', '没有雾时，山脊的轮廓最清楚。起雾后，部分轮廓隐去，山丘的高低反而能从雾的流向里读出来。'],
    en: ['Tea hill diffuser', 'What happens to the hills when mist rises?', 'The ridges are sharpest in clear air. Mist softens their outlines, but its path traces the dips between the hills.'],
  },
  '02-17': {
    zh: ['连杆吊灯', '灯臂交叠时，怎样看清连接方式？', '俯视图把灯臂的间距交代得最清楚，却压平了高度。换到斜视角，再看灯头与连杆的高低关系。'],
    en: ['Articulated chandelier', 'How do the overlapping arms connect?', 'A top view makes spacing clear but flattens the heights. An oblique view shows how the lamp heads sit relative to the arms.'],
  },
  '04-40': {
    zh: ['桌面雪花球', '透明的球体怎样从背景里显出来？', '亮场能看清桌面的细节，暗场则让玻璃上的高光更醒目。对照两张图，沿着那道亮边找球体的轮廓。'],
    en: ['Snow globe', 'What separates clear glass from its background?', 'A bright scene reveals the tabletop. A dark one draws attention to the reflections. Follow the thin highlight around the globe in both views.'],
  },
  'roof-rack': {
    zh: ['车顶架与车尾架', '看整车，还是看固定方式？', '公路合成图让人一眼看出车架与整车的比例。换成白底近景，侧板冲孔和绑带的位置才看得清。'],
    en: ['Roof and rear racks', 'Where does the rack sit and how is it secured?', 'The road composite shows the rack in proportion to the truck. Close-ups against white make the side panel holes and straps easier to inspect.'],
  },
}
