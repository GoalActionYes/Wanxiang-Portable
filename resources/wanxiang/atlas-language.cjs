'use strict'
const raw=[
'摄影,相片,照片,真人,写实=realistic photograph|动漫,二次元,日漫,动画=anime art|插画,绘画,手绘=digital illustration|三维渲染,3d,三渲二=3d render|漫画,分镜=manga comics|水彩=watercolor art|像素画,像素=pixel art|线稿,素描=pencil sketch|油画=oil painting|概念设计,设定图=concept art|游戏截图,截图,实机=video game screenshot|海报=poster design',
'人物,人像,人物照,角色,人=portrait of a person|自然风光,风景,景色,风光,大自然=natural landscape|建筑,楼房,房屋=architecture|动物=animal|花卉植物,植物,花草=flowers and plants|交通工具,车辆=vehicle|美食,食物,餐点=food|物品,静物,物体=still life objects|文字页,文字,文档=text document|图案,纹理,材质=pattern texture|界面,菜单=game user interface',
'人物特写,特写,近景,大头照=close up portrait|半身像,半身,上半身=waist up portrait|全身像,全身=full body portrait|场景远景,远景,全景,大场景=wide shot scenery|俯视,俯拍,航拍=overhead view|背影,背面=back view|侧脸,侧面=side profile',
'单人,独自,一个人=one person alone|双人,两个人,两人=two people|多人,人群,合照=group of people|无人,没有人=empty scenery without people',
'室内,房间,室内场景=room interior|街道,街景,街头,街上,马路,小巷=city street|城市,都市,城市风光,高楼=city skyline|海边,海滩,沙滩,海岸=beach by the sea|海洋,大海,海面,海水,海,水下=ocean|森林,树林,树木,树=forest|山脉,高山,雪山,山=mountains|天空,蓝天,云朵,云层,白云=cloudy sky|湖泊,河流,水面,湖,河=lake and river|草地,草原,田野=grass field|太空,宇宙,星球=outer space|花园,花田,花朵,鲜花,花=flowers|简洁背景,纯色背景,干净背景,白底,白色背景,纯白背景,简单背景=plain studio background',
'夜景,夜晚,深夜,晚上,黑夜,夜里,夜色,夜间,夜=night time|黄昏,日落,傍晚,夕阳,晚霞,落日=sunset|日出,清晨,晨曦,黎明=sunrise|晴天,白天,阳光,日光=sunny daylight|阴天,阴沉=overcast sky|星空,星星,银河,繁星=starry night sky',
'科幻,未来感,未来,太空科幻=science fiction|机甲,机械,机器人=mecha robot|奇幻,魔法,幻想,魔幻=fantasy magic|古风,国风,中式,中国风,汉服=traditional chinese style|赛博朋克,赛博,霓虹,灯红酒绿=cyberpunk neon lights|校园,学校,教室=school classroom|日常生活,日常,生活感=everyday life|战争,战斗,动作场面=battle action|现代,时尚=fashion photography',
'猫,小猫,猫咪=cat|狗,小狗,狗狗=dog|鸟,飞鸟=bird|汽车,车,轿车=car|摩托车,摩托=motorcycle|飞机=airplane|船,船只=boat|其他=other scenery',
'雨天,下雨,雨水,雨,雨夜的=rainy weather|下雪,雪景,雪地,积雪,雪=snowy landscape|薄雾,浓雾,雾,朦胧=fog and mist|室内光,灯光=lamp light|逆光,背光=backlit|其他光线=normal daylight'
]
const groups=raw.map(s=>s.split('|').map(x=>{const [name,phrase]=x.split('=');return [name.split(','),phrase]}))
const extra='雨夜=rainy night|黑白,灰度,单色=black and white|彩色,色彩鲜艳,多彩=colorful|暗色调,暗调,暗黑,低光,暗色=dark moody|浅色调,明亮,亮色=bright light|横图,横构图,横向=landscape format|竖图,竖构图,纵向=vertical format|方图=square format|长图=long vertical format|红色系,红色,红,红调=red|蓝色系,蓝色调,蓝色,蓝调,蓝=blue|绿色系,绿色,绿,绿调=green|黄色系,黄色,黄=yellow|紫色系,紫色,紫=purple|青色系,青色=cyan|橙色系,橙色,橙=orange|粉色系,粉色,粉红=pink|棕色,棕=brown|金色,金=golden|银色=silver|灰色,灰=gray|黑色,黑=black|白色,白=white|冷色调,冷色=cool tones|暖色调,暖色=warm tones|低饱和,淡雅=muted colors|高饱和=vivid colors|电影感,电影,电影风=cinematic|女孩,女人,女生,女性,少女,美女=woman|男生,男人,男性,男孩,少年=man|长发,长头发=long hair|短发=short hair|头发,发色,发=hair|微笑,笑容=smile|眼睛=eyes|衣服,服装,穿搭=clothing|裙子,连衣裙,长裙=dress|制服=uniform|盔甲,铠甲=armor|帽子=hat|眼镜=glasses|雨伞,撑伞,伞=umbrella|月亮,月光=moonlight|雪花=snowflakes|樱花=cherry blossom|玫瑰=rose|蝴蝶=butterfly|龙=dragon|耳机=headphones|图片壁纸,桌面壁纸,壁纸=wallpaper|角色设计=character design|游戏=video game|可爱,萌=cute|漂亮,好看,美丽=beautiful|梦幻=ethereal|温馨,温柔,治愈=cozy soft light|恐怖=horror|孤独,孤单=lonely|复古,怀旧= vintage|日系,日本=Japanese style|港风=Hong Kong style|沙漠=desert|花瓣=petals|城堡=castle|公路=road|火车,列车=train|咖啡馆,咖啡店=cafe|剑,长剑=sword|坐着,坐姿=sitting|站着,站姿=standing|奔跑=running|飞行=flying|风,刮风=windy|水,水中=water|光影,光线=lighting|火焰,火=fire|电脑=computer|镜头=photograph|极简=minimalist|黑发=black hair|白发=white hair|金发=blonde hair|蓝发=blue hair'
const dict=[...groups.flat(),...extra.split('|').map(x=>{const [k,v]=x.split('=');return [k.split(','),v]})].flatMap(([a,v])=>a.map(w=>[w,v])).sort((a,b)=>b[0].length-a[0].length)
function translate(s){
 let t=s.normalize('NFKC').toLowerCase().replace(/(我想看|帮我|给我|找一下|找一找|找几张|找一张|来几张|找出|找点|风格|一张|那种|照片里|图片里)/g,''),words=[]
 for(let i=0;i<t.length;){
  const entry=dict.find(([k])=>t.startsWith(k,i))
  if(entry){words.push(entry[1]);i+=entry[0].length;continue}
  const en=t.slice(i).match(/^[a-z0-9]+/)
  if(en){words.push(en[0]);i+=en[0].length;continue}
  i++
 }
 return [...new Set(words)].join(' ').slice(0,320)
}
module.exports={groups,translate}