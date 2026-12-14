"""Idempotently import source-backed Shanghai village and destination records."""

import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.core.database import SessionLocal
from app.models import Resource, ResourceSource, Village
from app.services.seed_service import _ensure_chinese_table_comments, _ensure_runtime_columns


VILLAGE_MAP_POIS = {
    "莲湖村": (121.002415, 31.059178, "B0FFFFOYVL"),
    "岑卜村": (120.942528, 31.059054, "B00156GSXU"),
    "东勤村": (121.342961, 30.963499, "B001557UVZ"),
    "余村": (119.614588, 30.523366, "B023C02L58"),
    "宏村": (117.989956, 30.002582, "B022F00F44"),
    "篁岭村": (118.118248, 29.321360, "B031900G0C"),
    "沙溪古镇": (99.849895, 26.315721, "B03680I3LO"),
    "袁家村": (108.538698, 34.590240, "B0GUKACX5K"),
    "肇兴侗寨": (109.170752, 25.906520, "B0FFF73RYK"),
}

RESOURCE_MAP_POIS = {
    ("莲湖村", "青西郊野公园水上森林"): (121.007458, 31.070946, "B0G24NBHQK"),
    ("东勤村", "茂盛山房"): (121.343304, 30.964016, "B00155QOLN"),
    ("东勤村", "夜榭听舟村咖"): (121.343793, 30.956257, "B0L6RHVS8J"),
    ("东勤村", "东勤村滨江步道与休闲林地"): (121.354052, 30.974244, "B0L3JHDM40"),
    ("东勤村", "泊舟里文化驿站"): (121.344226, 30.956349, "B0LDSAWL3T"),
    ("余村", "余村矿山遗址公园"): (119.588910, 30.520761, "B0LBSDUBGP"),
    ("宏村", "南湖书院"): (117.989121, 30.001207, "B0FFFFBFA0"),
    ("宏村", "月沼"): (117.989424, 30.003008, "B022F0MXRQ"),
    ("篁岭村", "篁岭晒秋人家"): (118.119625, 29.320475, "B0K2PZBGZ6"),
    ("篁岭村", "篁岭天街古巷"): (118.117741, 29.321715, "B0G0R4BSSG"),
    ("篁岭村", "篁岭梯田花海"): (118.124581, 29.309772, "B0FFKPSVIP"),
    ("沙溪古镇", "兴教寺"): (99.852845, 26.315980, "B036800EDX"),
    ("沙溪古镇", "寺登街古集市"): (99.852755, 26.315982, "B036800CM7"),
}


VILLAGES = [
    {
        "name": "莲湖村",
        "province": "上海市",
        "city": "上海市",
        "district": "青浦区",
        "town": "金泽镇",
        "description": "位于青西郊野公园核心区域的大莲湖畔，官方资料介绍其以湿地、田园景观和千亩荷塘为特色，村与公园相互交融。荷花与水上森林景观具有季节性。",
        "cover_image_url": "https://www.shanghai.gov.cn/cmsres/04/047f7f136ec44fb89c27e6745fc93508/b92d3e74e8214c03b0e563b606722a7c.png",
        "source_url": "https://www.shanghai.gov.cn/nw17239/20260630/7e2b1beb89754912a84e015515c32165.html",
    },
    {
        "name": "岑卜村",
        "province": "上海市",
        "city": "上海市",
        "district": "青浦区",
        "town": "金泽镇",
        "description": "青浦区金泽镇的水乡村落。上海市政府公开文旅资料介绍了村内水道、水杉林及水上活动体验；具体经营点、开放时间和活动供应情况需以现场或运营方信息为准。",
        "cover_image_url": "https://www.shanghai.gov.cn/cmsres/57/576b56b261fc4c7fba1943bb4549b9c9/ceaf021ec78b470022eec54aefb00cc7.jpg",
        "source_url": "https://www.shanghai.gov.cn/nw17239/20260521/4ecd1a53e8734da4944cda5141f805e9.html",
    },
    {
        "name": "东勤村",
        "province": "上海市",
        "city": "上海市",
        "district": "松江区",
        "town": "叶榭镇",
        "description": "叶榭镇近江乡村目的地。上海市农业农村委员会公开报道介绍了村内滨江步道、滨江休闲林地、茂盛山房、村咖及落戗屋、泊舟里等乡村文旅资源。",
        "cover_image_url": "https://zhuanti.mct.gov.cn/Uploads/Picture/2022/07/20/u62d754a50f833.jpg",
        "source_url": "https://nyncw.sh.gov.cn/mtbd/20260214/fe48a8b973be44b192233985a15b86e4.html",
    },
    {
        "name": "余村",
        "province": "浙江省",
        "city": "湖州市",
        "district": "安吉县",
        "town": "天荒坪镇",
        "description": "安吉县天荒坪镇的生态旅游村。公开资料介绍了余村“两山”会址公园、矿山遗址公园及花木基地等景观，相关游览和运营信息以现场公告为准。",
        "cover_image_url": "https://lianghui.people.com.cn/NMediaFile/2024/0304/MAIN170948520651660P53A2S32.jpeg",
        "source_url": "https://www.cnbamboo.cn/yucun3.html",
    },
    {
        "name": "宏村",
        "province": "安徽省",
        "city": "黄山市",
        "district": "黟县",
        "town": "宏村镇",
        "description": "黟县宏村镇的古村落与旅游目的地。黄山市公开资料介绍了牛形水系格局、南湖、月沼及南湖书院等文化景观。",
        "source_url": "https://www.huangshan.gov.cn/site/tpl/4636?id=19779&type=scenic",
    },
    {
        "name": "篁岭村",
        "province": "江西省",
        "city": "上饶市",
        "district": "婺源县",
        "town": "江湾镇",
        "description": "婺源县江湾镇的山地古村与旅游景区。篁岭景区公开资料介绍了晒秋民俗、天街古巷和梯田花海；花期、活动及景区运营信息具有时效性。",
        "cover_image_url": "https://www.wyhl.cc/mediaLibrary/imageLibrary/image/20241022/20241022010816_35397.jpg",
        "source_url": "https://www.wyhl.cc/index.shtml",
    },
    {
        "name": "沙溪古镇",
        "province": "云南省",
        "city": "大理白族自治州",
        "district": "剑川县",
        "town": "沙溪镇",
        "description": "剑川县沙溪镇的历史文化街区。剑川县公开资料介绍寺登街古集市、古戏台、兴教寺及茶马古道相关遗存。",
        "source_url": "https://www.jianchuan.gov.cn/jcxrmzf/c108508/pc/content/1984051176046432256/content_1984051176046432256.html",
    },
    {
        "name": "袁家村",
        "province": "陕西省",
        "city": "咸阳市",
        "district": "礼泉县",
        "town": "烟霞镇",
        "description": "礼泉县烟霞镇的关中民俗体验村。国家发展改革委和袁家村公开资料介绍了关中民俗体验地、传统作坊、小吃街与祠堂街等内容。",
        "cover_image_url": "https://www.wenming.cn/wmzthc/20250218/bdcfe2ae1e874755bb067a20efe2dfb1/20250218bdcfe2ae1e874755bb067a20efe2dfb1_20250218c4fbcd1df57e4c86a619f7e4dea90177.png",
        "source_url": "https://www.ndrc.gov.cn/xwdt/ztzl/qgxclydxal/mswhytx/202004/t20200423_1226450.html",
    },
    {
        "name": "肇兴侗寨",
        "province": "贵州省",
        "city": "黔东南苗族侗族自治州",
        "district": "黎平县",
        "town": "肇兴镇",
        "description": "黎平县肇兴镇的侗族传统村寨。公开资料介绍了鼓楼、花桥、吊脚楼、侗族大歌及蓝靛染、蜡染等民族文化资源。",
        "cover_image_url": "https://zhuanti.mct.gov.cn/Uploads/Picture/2023/07/17/u64b4eaf8a0848.jpg",
        "source_url": "https://www.gzszx.gov.cn/gzzxb/web/doc/detail/3729/A4",
    },
]

RESOURCES = [
    {
        "village": "莲湖村",
        "name": "莲湖村千亩荷塘",
        "resource_type": "nature",
        "address": "上海市青浦区金泽镇莲湖村",
        "description": "上海市政府公开资料记载，莲湖村有1000多亩、30余种荷花，花期集中在夏季；具体观赏状态随季节变化。",
        "cover_image_url": "https://www.shanghai.gov.cn/cmsres/c7/c7caa40ca10e4e31baafeeca782e42dd/e0fbfb56950778337a064f7600ce9461.jpg",
        "source_url": "https://www.shanghai.gov.cn/nw17239/20260630/7e2b1beb89754912a84e015515c32165.html",
        "tags": ["荷塘", "季节景观", "田园"],
    },
    {
        "village": "莲湖村",
        "name": "青西郊野公园水上森林",
        "resource_type": "nature",
        "address": "上海市青浦区紫莲路500号",
        "description": "上海市政府资料介绍，青西郊野公园以湿地为特色，设有池杉、落羽杉组成的水上森林及大莲湖环湖步道。生态保育区域请遵守现场管理要求。",
        "cover_image_url": "https://www.shanghai.gov.cn/cmsres/30/30c9b16b33ba4337bdbbb9562bae0234/a5da7580ce4fb5643b0740949108b760.jpg",
        "source_url": "https://www.shanghai.gov.cn/nw17239/20260626/589014ef961c458a871a88c9a01d0022.html",
        "tags": ["湿地", "水上森林", "步道", "观鸟"],
    },
    {
        "village": "岑卜村",
        "name": "岑卜村水上森林与水乡河道",
        "resource_type": "nature",
        "address": "上海市青浦区金泽镇岑卜村（具体点位待核验）",
        "description": "上海市政府文旅资料以岑卜村为起点介绍水杉林水道与乡村水上体验。该条目用于标记自然体验主题，不代表某家经营者、活动时段或可预约服务已核实。",
        "cover_image_url": "https://www.shanghai.gov.cn/cmsres/57/576b56b261fc4c7fba1943bb4549b9c9/ceaf021ec78b470022eec54aefb00cc7.jpg",
        "source_url": "https://www.shanghai.gov.cn/nw17239/20260521/4ecd1a53e8734da4944cda5141f805e9.html",
        "tags": ["水乡", "水杉林", "自然景观"],
    },
    {
        "village": "东勤村",
        "name": "茂盛山房",
        "resource_type": "homestay",
        "address": "上海市松江区叶榭镇东勤村（门牌地址待核验）",
        "description": "官方乡村旅游资料介绍其为江南园林风格的园林文化教育产业园，包含盆景展示与园艺体验信息。住宿、餐饮、活动和营业情况请以运营方最新信息为准。",
        "cover_image_url": "https://zhuanti.mct.gov.cn/Uploads/Picture/2022/07/20/u62d754a50f833.jpg",
        "source_url": "https://zhuanti.mct.gov.cn/xcszbwg2022/shanghai/detail/1991.html",
        "verification_status": "pending_operation",
        "tags": ["江南园林", "盆景", "乡村民宿", "园艺"],
    },
    {
        "village": "东勤村",
        "name": "夜榭听舟村咖",
        "resource_type": "cafe",
        "address": "上海市松江区叶榭镇东勤村（具体门牌待核验）",
        "description": "上海市农业农村委员会转载的公开报道将其介绍为东勤村乡村市集核心区的村咖。当前营业时间、价格及服务情况未核实。",
        "cover_image_url": "https://zhuanti.mct.gov.cn/Uploads/Picture/2022/07/20/u62d754a50f833.jpg",
        "source_url": "https://nyncw.sh.gov.cn/mtbd/20260214/fe48a8b973be44b192233985a15b86e4.html",
        "verification_status": "pending_operation",
        "tags": ["村咖", "乡村市集", "休闲"],
    },
    {
        "village": "东勤村",
        "name": "东勤村滨江步道与休闲林地",
        "resource_type": "nature",
        "address": "上海市松江区叶榭镇东勤村黄浦江沿岸（入口点位待核验）",
        "description": "公开报道记载村内有滨江步道和滨江休闲林地，并介绍了步道、凉亭及主题花园等景观。露营规则、开放时间和现场通行状况需另行核实。",
        "cover_image_url": "https://zhuanti.mct.gov.cn/Uploads/Picture/2022/07/20/u62d754a50f833.jpg",
        "source_url": "https://nyncw.sh.gov.cn/mtbd/20260214/fe48a8b973be44b192233985a15b86e4.html",
        "verification_status": "pending_operation",
        "tags": ["滨江", "步道", "林地", "自然观察"],
    },
    {
        "village": "东勤村",
        "name": "泊舟里文化驿站",
        "resource_type": "culture",
        "address": "上海市松江区叶榭镇东勤村（具体位置待核验）",
        "description": "公开报道介绍其集中展示东勤村非遗、产业发展历程、革命先辈精神与乡贤事迹；开放时间和参观安排未核实。",
        "cover_image_url": "https://zhuanti.mct.gov.cn/Uploads/Picture/2022/07/20/u62d754a50f833.jpg",
        "source_url": "https://nyncw.sh.gov.cn/mtbd/20260214/fe48a8b973be44b192233985a15b86e4.html",
        "verification_status": "pending_operation",
        "tags": ["文化展示", "非遗", "乡村历史"],
    },
    {
        "village": "东勤村",
        "name": "落戗屋",
        "resource_type": "culture",
        "address": "上海市松江区叶榭镇东勤村（具体位置待核验）",
        "description": "公开报道记载的百年老宅，现用于课堂间党群服务点等公共功能；非日常开放景点，参观需先确认。",
        "cover_image_url": "https://zhuanti.mct.gov.cn/Uploads/Picture/2022/07/20/u62d754a50f833.jpg",
        "source_url": "https://nyncw.sh.gov.cn/mtbd/20260214/fe48a8b973be44b192233985a15b86e4.html",
        "verification_status": "pending_operation",
        "tags": ["历史建筑", "乡村文化"],
    },
    {
        "village": "余村", "name": "余村矿山遗址公园", "resource_type": "nature",
        "description": "余村公开景点资料记载，原矿山停产后经生态修复，并于2016年改造为矿山遗址公园，用于展示村庄从矿业转向生态发展的历程。具体游览区域以现场管理为准。",
        "source_url": "https://www.cnbamboo.cn/yucun3.html", "tags": ["矿山遗址", "生态修复", "乡村发展"],
    },
    {
        "village": "余村", "name": "余村花木基地木栈道", "resource_type": "nature",
        "description": "余村公开景点资料介绍，花木苗木基地设有木栈道，可沿步道观赏村内绿化与季节性花木。",
        "source_url": "https://www.cnbamboo.cn/yucun3.html", "tags": ["花木", "木栈道", "自然观察"],
    },
    {
        "village": "余村", "name": "余村果园农事体验", "resource_type": "nature",
        "address": "浙江省湖州市安吉县天荒坪镇余村（经营点位及供应情况待确认）",
        "description": "公开景点资料将余村果园介绍为农业与自然教育体验资源，包含果蔬采摘、农事体验等内容；具体经营者、开放时间和预约状态需另行确认。",
        "source_url": "https://www.cnbamboo.cn/yucun3.html", "verification_status": "pending_operation",
        "tags": ["农事体验", "亲子", "果蔬"],
    },
    {
        "village": "宏村", "name": "南湖书院", "resource_type": "culture",
        "description": "黄山市公开的宏村景点资料列出的历史文化景观，位于宏村南湖一带。",
        "source_url": "https://www.huangshan.gov.cn/site/tpl/4636?id=19779&type=scenic", "tags": ["书院", "徽州文化", "历史建筑"],
    },
    {
        "village": "宏村", "name": "月沼", "resource_type": "nature",
        "description": "宏村牛形水系的重要组成部分。黄山市公开资料介绍其与南湖、水圳共同构成村落水系景观。",
        "source_url": "https://www.huangshan.gov.cn/site/tpl/4636?id=19779&type=scenic", "tags": ["水系", "古村景观", "徽州"],
    },
    {
        "village": "宏村", "name": "宏村传统木雕建筑艺术", "resource_type": "culture",
        "description": "宏村古建筑及传统装饰艺术主题条目。当前记录用于介绍村落建筑文化，不代表存在单独经营的“三雕体验坊”或可预约体验服务。",
        "source_url": "https://www.huangshan.gov.cn/site/tpl/4636?id=19779&type=scenic", "tags": ["徽派建筑", "木雕", "文化观察"],
    },
    {
        "village": "篁岭村", "name": "篁岭晒秋人家", "resource_type": "culture",
        "description": "篁岭景区官方资料介绍的传统晒秋民俗与古村景观。晒秋呈现受季节和天气影响，具体活动安排以景区公告为准。",
        "source_url": "https://new.wyhl.cc/site/wyhl/lyzx/jqgg/detail2024-09-03-294.html", "tags": ["晒秋", "民俗", "古村"],
    },
    {
        "village": "篁岭村", "name": "篁岭天街古巷", "resource_type": "culture",
        "description": "篁岭景区官方资料介绍的古村街巷和传统建筑游览区域；商铺及活动信息以景区实时公告为准。",
        "cover_image_url": "https://www.wyhl.cc/mediaLibrary/imageLibrary/image/20241022/20241022010816_35397.jpg",
        "source_url": "https://www.wyhl.cc/index.shtml", "tags": ["古巷", "徽派建筑", "街区"],
    },
    {
        "village": "篁岭村", "name": "篁岭梯田花海", "resource_type": "nature",
        "description": "篁岭景区官方资料介绍的梯田花海景观，主要观赏效果随花期和季节变化。",
        "source_url": "https://new.wyhl.cc/site/wyhl/lyzx/jqgg/detail2024-09-03-294.html", "tags": ["梯田", "花海", "季节景观"],
    },
    {
        "village": "沙溪古镇", "name": "寺登街古集市", "resource_type": "culture",
        "description": "剑川县公开资料介绍的寺登街历史街区，曾是茶马古道上的古集市，至今保留街市空间与相关历史遗存。",
        "source_url": "https://www.jianchuan.gov.cn/jcxrmzf/c108508/pc/content/1984051176046432256/content_1984051176046432256.html", "tags": ["茶马古道", "历史街区", "集市"],
    },
    {
        "village": "沙溪古镇", "name": "兴教寺", "resource_type": "culture",
        "description": "剑川县公开资料介绍，兴教寺位于沙溪寺登街核心区域，始建于明代，保存有相关古建筑与壁画遗存。参观规则以现场管理为准。",
        "source_url": "https://www.jianchuan.gov.cn/jcxrmzf/c107051/pc/102098/pc/content/1984434597436428288/content_1984434597436428288.html", "tags": ["古建筑", "寺院", "壁画"],
    },
    {
        "village": "沙溪古镇", "name": "沙溪古镇乡野漫步", "resource_type": "nature",
        "description": "剑川县公开资料介绍沙溪古镇周边自然风貌、历史街巷与溪流环境，适合以步行为主了解古镇空间；不承诺特定骑行线路或设施。",
        "source_url": "https://www.jianchuan.gov.cn/jcxrmzf/c108508/pc/content/1984051176046432256/content_1984051176046432256.html", "tags": ["古镇漫步", "乡野", "溪流"],
    },
    {
        "village": "袁家村", "name": "关中民俗小吃街", "resource_type": "food",
        "description": "袁家村公开资料介绍的小吃街区，以关中地方小吃和传统制作方式为主题；具体店铺供应及价格以现场为准。",
        "source_url": "https://www.yuanjiacun.net/nd.jsp?id=19", "tags": ["关中美食", "传统作坊", "乡村消费"],
    },
    {
        "village": "袁家村", "name": "袁家村传统作坊街", "resource_type": "culture",
        "description": "国家发展改革委及袁家村公开资料介绍的传统作坊与关中民俗体验区域；各作坊营业、体验和供应状态需以经营方为准。",
        "source_url": "https://www.ndrc.gov.cn/xwdt/ztzl/qgxclydxal/mswhytx/202004/t20200423_1226450.html", "tags": ["民俗", "传统作坊", "非遗"],
    },
    {
        "village": "袁家村", "name": "袁家村民俗客栈", "resource_type": "homestay",
        "description": "袁家村村内住宿资源类别条目；具体经营主体、地址、房态和价格未在当前来源中核实，请以经营方信息为准。",
        "source_url": "https://www.yuanjiacun.net/col.jsp?id=101", "verification_status": "pending_operation",
        "tags": ["住宿", "民俗"],
    },
    {
        "village": "肇兴侗寨", "name": "肇兴鼓楼群", "resource_type": "culture",
        "description": "公开资料介绍的侗寨木构建筑景观，鼓楼与花桥、吊脚楼共同构成肇兴侗寨的传统空间特色。",
        "source_url": "https://www.gzszx.gov.cn/gzzxb/web/doc/detail/3729/A4", "tags": ["鼓楼", "侗族建筑", "传统村寨"],
    },
    {
        "village": "肇兴侗寨", "name": "侗族大歌文化体验", "resource_type": "culture",
        "description": "肇兴侗寨公开资料介绍的侗族大歌文化资源。演出场次、时间及是否提供游客体验需查询当日公告。",
        "source_url": "https://www.gzszx.gov.cn/gzzxb/web/doc/detail/3729/A4", "verification_status": "pending_operation",
        "tags": ["侗族大歌", "非遗", "音乐"],
    },
    {
        "village": "肇兴侗寨", "name": "侗族蓝靛染与蜡染工艺", "resource_type": "culture",
        "description": "公开资料介绍的侗族蓝靛染、蜡染传统技艺；本条目是文化资源介绍，不代表具体工坊当前营业或可预约。",
        "source_url": "https://www.gzszx.gov.cn/gzzxb/web/doc/detail/3729/A4", "verification_status": "pending_operation",
        "tags": ["蓝靛染", "蜡染", "传统技艺"],
    },
]

RESOURCE_ALIASES = {
    "泊舟里文化驿站": "泊舟里·造物集",
    "东勤村滨江步道与休闲林地": "东勤滨江开放林地",
    "余村花木基地木栈道": "余村竹海步道",
    "余村果园农事体验": "余村青创农场",
    "宏村传统木雕建筑艺术": "徽州三雕体验坊",
    "沙溪古镇乡野漫步": "沙溪田园骑行",
    "袁家村传统作坊街": "非遗手工作坊",
    "侗族大歌文化体验": "侗族大歌表演",
    "侗族蓝靛染与蜡染工艺": "侗布蜡染工坊",
    "篁岭天街古巷": "天街古巷",
}


def import_records(db):
    villages_by_name = {}
    for data in VILLAGES:
        village = db.query(Village).filter(Village.name == data["name"]).first()
        if village is None:
            village = Village(name=data["name"])
            db.add(village)
        for key, value in data.items():
            setattr(village, key, value)
        village.verification_level = "source_confirmed"
        village.village_type = "village"
        if data["name"] in VILLAGE_MAP_POIS:
            village.center_lng, village.center_lat, village.amap_poi_id = VILLAGE_MAP_POIS[data["name"]]
            village.verification_level = "coordinate_pending"
        if data["name"] in {"莲湖村", "岑卜村"}:
            village.development_stage = "verified"
        if data.get("clear_unverified_coordinates"):
            village.center_lng = 0
            village.center_lat = 0
            village.amap_poi_id = ""
        villages_by_name[data["name"]] = village
    db.flush()

    for target_name, old_name in RESOURCE_ALIASES.items():
        if target_name == old_name:
            continue
        village_name = next(item["village"] for item in RESOURCES if item["name"] == target_name)
        old = db.query(Resource).join(Village).filter(
            Village.name == village_name,
            Resource.name == old_name,
        ).first()
        target = db.query(Resource).join(Village).filter(
            Village.name == village_name,
            Resource.name == target_name,
        ).first()
        if old and target is None:
            old.name = target_name
        elif old and target is not None:
            db.query(ResourceSource).filter(ResourceSource.resource_id == old.id).delete(synchronize_session=False)
            old.is_active = False
            old.verification_status = "pending"
            old.source_url = ""
            old.cover_image_url = ""
            old.longitude = 0
            old.latitude = 0

    obsolete = db.query(Resource).join(Village).filter(
        Village.name == "东勤村",
        Resource.name == "东勤村村史与古建筑线索",
    ).first()
    if obsolete:
        db.query(ResourceSource).filter(ResourceSource.resource_id == obsolete.id).delete(synchronize_session=False)
        obsolete.is_active = False
        obsolete.verification_status = "pending"
        obsolete.source_url = ""
        obsolete.cover_image_url = ""
        obsolete.longitude = 0
        obsolete.latitude = 0

    imported = 0
    for data in RESOURCES:
        village = villages_by_name[data["village"]]
        resource = db.query(Resource).filter(
            Resource.village_id == village.id,
            Resource.name == data["name"],
        ).first()
        if resource is None:
            alias = RESOURCE_ALIASES.get(data["name"])
            if alias:
                resource = db.query(Resource).filter(
                    Resource.village_id == village.id,
                    Resource.name == alias,
                ).first()
                if resource:
                    resource.name = data["name"]
        if resource is None:
            resource = Resource(village_id=village.id, name=data["name"], resource_type=data["resource_type"])
            db.add(resource)
            imported += 1
        for key, value in data.items():
            if key not in {"village", "source_url"}:
                setattr(resource, key, value)
        resource.verification_status = data.get("verification_status", "source_confirmed")
        resource.is_active = True
        resource.source_url = data["source_url"]
        map_poi = RESOURCE_MAP_POIS.get((data["village"], data["name"]))
        if map_poi:
            resource.longitude, resource.latitude, resource.amap_poi_id = map_poi
            if not data.get("verification_status"):
                resource.verification_status = "pending"
        source = db.query(ResourceSource).filter(
            ResourceSource.resource_id == resource.id,
            ResourceSource.url == data["source_url"],
        ).first() if resource.id else None
        if source is None:
            db.flush()
            source = ResourceSource(
                resource_id=resource.id,
                source_type="official",
                title="政府/文旅部门公开资料",
                url=data["source_url"],
                reliability_level="official",
                review_status="pending",
            )
            db.add(source)
        if map_poi:
            map_url = f"https://www.amap.com/place/{map_poi[2]}"
            map_source = db.query(ResourceSource).filter(
                ResourceSource.resource_id == resource.id,
                ResourceSource.url == map_url,
            ).first() if resource.id else None
            if map_source is None:
                db.flush()
                db.add(ResourceSource(
                    resource_id=resource.id,
                    source_type="amap_poi",
                    title="高德地图坐标候选（待管理端核实）",
                    url=map_url,
                    reliability_level="official",
                    review_status="pending",
                ))
    db.commit()
    return {"villages": len(VILLAGES), "resources_added": imported}


def main():
    db = SessionLocal()
    try:
        _ensure_runtime_columns(db)
        _ensure_chinese_table_comments(db)
        result = import_records(db)
        print(result)
    finally:
        db.close()


if __name__ == "__main__":
    main()
