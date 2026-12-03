/**
 * 年表データ（元の年表画像 assets/timeline/sanya-timeline.png から書き起こし）
 * lane: "society" = 社会情勢・制度策定 / "sanya" = 山谷地域での出来事と都市構造の変化
 * key: true = 元の年表で赤字だった主な出来事
 */
const PHOTO_DIR = "assets/timeline/photos/";

export const TIMELINE_TITLE = "山谷地域における寄せ場空間の系譜";
export const TIMELINE_SUBTITLE = "政治・災害・都市・建築";

export const TIMELINE_CHAPTERS = [
  {
    id: "shukuba",
    title: "宿場町としての発展",
    era: "江戸",
    period: "1594 — 1867",
    events: [
      { year: "1594", lane: "sanya", title: "隅田川に千住大橋がかけられ、整備" },
      { year: "1625", lane: "sanya", title: "千住宿が建設され、奥州街道、日光街道の宿場町として発展" },
      { year: "1635", lane: "society", title: "参勤交代の義務付け" },
      {
        year: "1651", lane: "sanya", title: "小塚原刑場",
        note: "刑場に行くには橋を渡った。罪人にとって、この世の見納めの場であると同時に、家族や身内の者にとっては処刑される者との今生の別れの場であり、互いがこの橋の上で泪を流したことから、「泪橋」の由来となった。"
      },
      { year: "1657", lane: "society", title: "明暦の大火" },
      {
        year: "1657", lane: "sanya", title: "新吉原遊廓の創設",
        note: "参勤交代や新吉原の開設により、宿が用意した薪（木賃）を使う自炊用の大部屋に、雑魚寝や旅芸人が多く宿泊した。"
      },
      { year: "1776", lane: "society", title: "「平賀源内」が静電気発生装置「エレキテル」を復元" },
      { year: "1853", lane: "society", title: "ペリー来航" }
    ],
    photos: [
      { src: PHOTO_DIR + "ph20-senju-map.jpg", caption: "千住宿の位置 1821年（伊能忠敬／大日本沿海輿地全図 第90図）" },
      { src: PHOTO_DIR + "ph13-hokusai-senju.jpg", caption: "葛飾北斎「冨嶽三十六景 従千住花街眺望ノ不二」千住宿の風景 1830年（Wikipedia）" }
    ]
  },
  {
    id: "ukezara",
    title: "受け皿としての街",
    era: "明治・大正",
    period: "1868 — 1922",
    intro: "明治維新の混乱期、山谷の木賃宿街に、時代の変革のうねりの中で無産化した士族や人、被差別部落民、土地を失った農民などが日雇い、人力車夫、紙屑拾いなどの生活困窮層として住みつくようになった。",
    events: [
      { year: "1868", lane: "society", title: "明治維新", key: true },
      { year: "1874", lane: "society", title: "恤救規則", note: "生活困窮者の公的救済を目的" },
      {
        year: "1887", lane: "society", title: "宿屋営業取締規則",
        note: "木賃宿を宿泊施設の一形態として、「賄（まかない）ヲ為サス木賃ソノ他ノ諸費ヲ受ケテ人ヲ宿泊セシムルモノ」と定義した。山谷地域は木賃宿営業許可地域に指定され、多くの生活困窮者が居住するようになった。"
      },
      { year: "1896", lane: "sanya", title: "石炭受け入れのため、隅田川駅が開業" },
      {
        year: "1911.4", lane: "sanya", title: "吉原の大火", key: true,
        note: "吉原の待合が火元となり台東区の北東部一体に燃え広がり、全焼五四二九戸の被害となった。"
      },
      {
        year: "1911.5", lane: "society", title: "貸座敷引手茶屋娼妓取締規則改正",
        note: "吉原の大火を受け、建物の構造に関する見直しが行われた。三階建て以上の建物の建設が不可となり、石、レンガ、塗屋等の不燃材料を用いた構造とすることが求められるようになった。"
      },
      {
        year: "1911", lane: "sanya", title: "玉姫公設長屋の建設",
        note: "吉原大火の後に被災者救済を目的として建設された日本初の公的住宅。東京の吉原（現在の台東区内）に建てられ、住宅だけでなく、敷地内に浴場、職業紹介所、託児所などを備えていた。"
      },
      { year: "1920", lane: "sanya", title: "「羊華堂洋品店」（イトーヨーカ堂のルーツ）が山谷町で創業" }
    ],
    photos: [
      { src: PHOTO_DIR + "ph19-yoshiwara-fire-map.jpg", caption: "吉原の大火 焼失区域図（『東京朝日新聞』明治44年4月10日）" },
      { src: PHOTO_DIR + "ph08-tamahime-nursery.jpg", caption: "玉姫公設長屋 託児所と長屋（『東京朝日新聞』明治44年9月26日）" },
      { src: PHOTO_DIR + "ph09-tamahime-row.jpg", caption: "玉姫公設長屋 第5・6号棟（『中央新聞』明治44年11月21日夕刊）" },
      { src: PHOTO_DIR + "ph10-tamahime-plan.jpg", caption: "玉姫公設長屋平面図（『建築雑誌』第391号 掲載図面の一部拡大）" },
      { src: PHOTO_DIR + "ph11-tamahime-layout.jpg", caption: "玉姫公設長屋配置図（『浅草区史』1914年）" }
    ]
  },
  {
    id: "fukko",
    title: "戦後復興と寄せ場",
    era: "大正・昭和",
    period: "1923 — 1954",
    intro: "福祉行政が充実していない時代までは、簡易旅館は福祉業務の一端も担っていた。宿泊者の扱いは宿経営者の責任であった。",
    events: [
      { year: "1923", lane: "society", title: "関東大震災", key: true },
      {
        year: "1928", lane: "sanya", title: "東京市 田中町簡易宿泊所の建設",
        note: "東京市が社会事業の一環として労働者のための宿泊施設を浅草区田中町（現＝台東区日本堤の城北労働・福祉センター本館のある場所）に建てた。蓄音機、ラジオ、碁将棋盤などが備えられた広々とした娯楽室があった。"
      },
      { year: "1929", lane: "society", title: "世界恐慌" },
      { year: "1930", lane: "sanya", title: "「玉姫公園」設立（帝都復興計画）" },
      {
        year: "1931", lane: "sanya", title: "「木賃宿」から「簡易旅館」に改称",
        note: "関東大震災によって、木賃宿は大きな損失を被り、その後一九三〇年ごろまでには震災直前とほぼ同様の規模にまで復活した。"
      },
      { year: "1939", lane: "society", title: "第二次世界大戦（〜1945）", key: true },
      { year: "1945", lane: "sanya", title: "テント", key: true },
      { year: "1945.9", lane: "society", title: "浮浪者保護事業（通称「かりこみ」）", key: true },
      { year: "1946", lane: "society", title: "生活保護法" },
      { year: "1948", lane: "society", title: "旅館業法", note: "警察署が担当していた旅館営業業務が保健所に移管された。" },
      { year: "1949", lane: "sanya", title: "緊急失業対策法" },
      {
        year: "1949", lane: "sanya", title: "山谷簡易宿泊所街の復興",
        note: "浅草山谷にはテント・ホテルが七棟（定員三三六〇人）、簡易旅館が四施設（定員三一七〇人）建設された。戦前から山谷地域で旅館業を営んでいた帰山家が大きな役割を果たした。"
      },
      { year: "1950", lane: "society", title: "新生活保護法" },
      { year: "1950", lane: "society", title: "住宅金融公庫法" },
      { year: "1950", lane: "sanya", title: "「光の家宿泊所」開業" },
      { year: "1951", lane: "society", title: "公営住宅法" }
    ],
    photos: [
      { src: PHOTO_DIR + "ph18-aerial-1947.jpg", caption: "戦後の山谷地区の航空写真（地理院地図より）" },
      { src: PHOTO_DIR + "ph06-kanoiya-party.jpg", caption: "「光の家宿泊所」2階で行われた開業の祝宴の様子 1950年（提供：ほていや）" },
      { src: PHOTO_DIR + "ph07-kanoiya-group.jpg", caption: "民生局後援「光の家宿泊所」の開業記念写真 1950年（提供：ほていや）" }
    ]
  },
  {
    id: "rodosha",
    title: "労働者の街「山谷」",
    era: "昭和",
    period: "1955 — 1988",
    intro: "日本経済の高度成長に伴い、土木・建設作業や港湾荷役作業の労働需要が高まり、山谷は全国有数の寄場に成長する。",
    events: [
      { year: "1955", lane: "society", title: "日本住宅公団法", note: "戦後の住宅不足への対処と内需の増加を目的とした。" },
      { year: "1960.8", lane: "sanya", title: "玉姫生活相談所設置" },
      { year: "1960.8", lane: "sanya", title: "『山谷旅館街宿泊人対策協議会』設置" },
      {
        year: "1960.8", lane: "sanya", title: "山谷暴動", key: true,
        note: "ドヤの番頭と宿泊者のけんかに対する処置をめぐり約一〇〇〇人がマンモス交番をおそい、多くの負傷者が出た。"
      },
      { year: "1964", lane: "society", title: "東京オリンピック" },
      { year: "1965.11", lane: "sanya", title: "城北福祉センターの発足", key: true },
      { year: "1968", lane: "sanya", title: "東京都民生局に「山谷対策室」が設置", key: true },
      { year: "1971", lane: "society", title: "ドルショック" },
      { year: "1972.12", lane: "sanya", title: "センター焼き討ち事件" },
      { year: "1973", lane: "society", title: "オイルショック" },
      { year: "1973", lane: "sanya", title: "特別就労対策事業開始" },
      { year: "1981", lane: "sanya", title: "山谷争議団の設立", key: true },
      { year: "1984", lane: "sanya", title: "「山友会」が任意団体として無料診療を中心に活動開始" },
      { year: "1986", lane: "society", title: "男女雇用機会均等法" },
      { year: "1987", lane: "sanya", title: "南千住汐入地区再開発" }
    ],
    photos: [
    ]
  },
  {
    id: "kaitai",
    title: "寄せ場の解体",
    era: "平成",
    period: "1989 — 1999",
    events: [
      { year: "1989", lane: "society", title: "バブル崩壊", note: "バブル崩壊により仕事が激減し、路上生活者が急増した。" },
      {
        year: "1994", lane: "sanya", title: "南千住地区住宅市街地総合整備事業",
        note: "三、四、八丁目にまたがる工業跡地を住宅地へと転換する大規模開発。直接的・間接的な立ち退きによって生活保護制度利用者や野宿者の生活空間が縮減した。"
      },
      { year: "1995", lane: "society", title: "阪神・淡路大震災", key: true },
      {
        year: "1996", lane: "sanya", title: "『山谷ルール』の構築",
        note: "東京都と二三区は、区内で保護した路上生活者に生活保護を適用した後、アパートが見つかるまでの一時的な居住先として、地域のドヤに送り込むという非公式ルールを構築。これにより、都内全域の生活困窮者が山谷に集中する構造が生まれた。"
      }
    ],
    photos: [
      { src: PHOTO_DIR + "ph03-sketch.jpg", caption: "簡易宿泊所のスケッチ" },
      { src: PHOTO_DIR + "ph04-room1.jpg", caption: "簡易宿泊所の個室" },
      { src: PHOTO_DIR + "ph05-room2.jpg", caption: "簡易宿泊所の個室" }
    ]
  },
  {
    id: "fukushi",
    title: "「福祉の街」化と再開発",
    era: "平成・令和",
    period: "2000 — 2026",
    events: [
      {
        year: "2000", lane: "sanya", title: "『山谷対策の今後のあり方について』公表", key: true,
        note: "「高度経済成長期から今日まで、日本経済の発展の下支えをしてきた山谷の日雇労働者の自立と安定した生活の実現、そして、この地域が都内他の地域と同じように誰もが住みやすいまちとなること。」を基本理念として設定。"
      },
      { year: "2001", lane: "sanya", title: "『台東区観光ビジョン』" },
      { year: "2002", lane: "society", title: "ホームレス特措法" },
      { year: "2002", lane: "society", title: "サッカー日韓ワールドカップ", key: true },
      { year: "2002", lane: "sanya", title: "「山友会」が NPO 法人化" },
      {
        year: "2002", lane: "sanya", title: "台東区北部地域 簡易宿泊所転換助成事業", key: true,
        note: "簡易宿所を、住宅、旅館・ホテル、商業施設などに建て替えたり改修したりする工事費の一部を台東区が助成する制度。機能転換は観光振興策と並行する形で進められ、二〇〇二年日韓ワールドカップ開催を機に加速した。"
      },
      { year: "2005", lane: "sanya", title: "南千住駅につくばエクスプレスの駅が開業" },
      { year: "2006", lane: "sanya", title: "汐入公園開園" },
      { year: "2008", lane: "society", title: "リーマン・ショック" },
      { year: "2010", lane: "sanya", title: "玉姫公園で『りんりんふぇす』開催" },
      { year: "2011", lane: "society", title: "東日本大震災" },
      { year: "2011", lane: "sanya", title: "『台東区新観光ビジョン』" },
      { year: "2015", lane: "society", title: "ホームレス自立支援施策" },
      {
        year: "2016", lane: "sanya", title: "台東区地区防災性向上の推進事業開始",
        note: "地域の防災性の向上を目的とした、木造建築物の耐火・準耐火建築物への建替えを支援。"
      },
      { year: "2016", lane: "sanya", title: "台東区観光振興計画 二〇二〇年に向けて" },
      { year: "2020", lane: "society", title: "新型コロナウイルス流行" },
      { year: "2021", lane: "society", title: "東京オリンピック" },
      { year: "2021", lane: "sanya", title: "台東区北部地域におけるリノベーション型まちづくり事業" },
      { year: "2022", lane: "society", title: "ロシアのウクライナ侵攻" },
      { year: "2022", lane: "sanya", title: "タイトーキタリズム始動" },
      { year: "2026", lane: "sanya", title: "山谷アーカイブ" }
    ],
    photos: [
      { src: PHOTO_DIR + "ph14-minamisenju-plan.jpg", caption: "南千住駅周辺地区計画図（荒川区）" },
      { src: PHOTO_DIR + "ph01-minamisenju-highrise.jpg", caption: "再開発による南千住駅周辺の高層マンション群" },
      { src: PHOTO_DIR + "ph02-hotel-2011.jpg", caption: "外国人向けのホテルへと転換した簡易宿所 2011年" }
    ]
  }
];
