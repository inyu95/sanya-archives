export const state = {
  viewer: null,
  /** @type {"life" | "memory" | null} */
  appMode: null,
  allMemoryPhotos: [],
  filteredMemoryPhotos: [],
  /** 過去写真シートの読込が完了したか（成功・失敗いずれでも true） */
  memoryDataLoaded: false,
  memoryDataSource: null,
  /** 町名・通り名・商店街名ラベル用 */
  placeLabelDataSource: null,
  /** 初回の地名→ピン演出を済ませたか */
  placeLabelsIntroDone: false,
  google3dTileset: null,
  fallbackBuildings: null,
  pointCloudViewer: null,
  pointCloudTileset: null,
  pointCloudPreviewLoadGeneration: 0,
  pointCloudModalLoadGeneration: 0,
  currentPointCloudAssetId: null,
  currentPointCloudAssetIds: [],
  currentPointCloudIndex: 0,
  currentPointCloudTitle: "",
  cachedTileset: null,
  cachedTilesetAssetId: null,
  cachedTilesetPromise: null,
  pointCloudScratchPos: null,
  pointCloudScratchA: null,
  pointCloudScratchB: null,
  pointCloudScratchHpr: null,
  pointCloudScratchEnu: null,
  allPins: [],
  filteredPins: [],
  pinHeightCache: new Map(),
  categoryOptions: [],
  roleOptions: [],
  roleColors: {},
  selectedCategories: new Set(),
  selectedRoles: new Set(),
  selectedYear: new Date().getFullYear(),
  yearSliderMin: 1930,
  yearSliderMax: new Date().getFullYear(),
  usesGoogle3DTiles: true,
  /** 現代地図の立体 / 2D（"3d" | "2d"）。デフォルトは 3D。歴史地図中は切替不可 */
  mapGeometryMode: "3d",
  /** Google 3D Tiles が視点上に十分描画されたか（地球を隠してよいか） */
  google3dTilesPainted: false,
  /** 起動: 地図タイル（または平面地図）の準備完了 */
  startupMapTilesReady: false,
  /** 起動: ピン／記憶データの準備完了 */
  startupPinDataReady: false,
  /** 起動画面でモード選択を許可するか（地図＋ピン双方の準備完了後） */
  mapReadyForSelection: false,
  defaultImageryLayer: null,
  basePaleLayer: null,
  mapGeometryReady: false,
  historicalImageryLayer: null,
  historicalMapActive: false,
  selectedPinEntity: null,
  savedCameraView: null,
  isCameraZoomed: false,
  /** Supabase 認証ユーザー（編集者） */
  authUser: null,
  isEditor: false,
  /** データ源: "supabase" | "sheets" | null */
  dataSource: null
};
