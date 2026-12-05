/** 操作方法シートの HTML（はてなボタンから表示） */
export const HELP_HTML = `
<section class="help-section">
  <h3>地図を動かす</h3>
  <p class="help-lead">マウスの場合</p>
  <div class="help-rows">
    <div class="help-row help-row--demo">
      <div class="help-fig help-fig--demo" aria-hidden="true">
        <div class="help-demo help-demo--orbit">
          <div class="help-mouse">
            <div class="help-mouse-shell">
              <span class="help-mouse-btn help-mouse-btn--left is-lit"></span>
              <span class="help-mouse-btn help-mouse-btn--right"></span>
              <span class="help-mouse-wheel"></span>
            </div>
            <span class="help-mouse-label">左クリック＋ドラッグ</span>
          </div>
        </div>
      </div>
      <div class="help-row-copy">
        <strong>回す・見回す</strong>
        <span>左ボタンを押しながら、左右に動かします</span>
      </div>
    </div>

    <div class="help-row help-row--demo">
      <div class="help-fig help-fig--demo" aria-hidden="true">
        <div class="help-demo help-demo--zoom">
          <div class="help-mouse">
            <div class="help-mouse-shell">
              <span class="help-mouse-btn help-mouse-btn--left"></span>
              <span class="help-mouse-btn help-mouse-btn--right"></span>
              <span class="help-mouse-wheel is-lit"></span>
            </div>
            <span class="help-zoom-arrows">
              <i class="help-zoom-up">▲</i>
              <i class="help-zoom-down">▼</i>
            </span>
            <span class="help-mouse-label">ホイールを回す</span>
          </div>
        </div>
      </div>
      <div class="help-row-copy">
        <strong>拡大・縮小</strong>
        <span>真ん中のホイールを前後に回します</span>
      </div>
    </div>

    <div class="help-row help-row--demo">
      <div class="help-fig help-fig--demo" aria-hidden="true">
        <div class="help-demo help-demo--pan">
          <div class="help-mouse">
            <div class="help-mouse-shell">
              <span class="help-mouse-btn help-mouse-btn--left"></span>
              <span class="help-mouse-btn help-mouse-btn--right is-lit"></span>
              <span class="help-mouse-wheel"></span>
            </div>
            <span class="help-mouse-label">右クリック＋ドラッグ</span>
          </div>
        </div>
      </div>
      <div class="help-row-copy">
        <strong>地図をずらす</strong>
        <span>右ボタンを押しながら、動かします</span>
      </div>
    </div>
  </div>

  <p class="help-lead help-lead--gap">スマホ・タブレットの場合</p>
  <div class="help-rows">
    <div class="help-row help-row--demo">
      <div class="help-fig help-fig--demo" aria-hidden="true">
        <div class="help-demo help-demo--touch-orbit">
          <div class="help-phone">
            <span class="help-finger"></span>
          </div>
          <span class="help-mouse-label">1本指でなぞる</span>
        </div>
      </div>
      <div class="help-row-copy">
        <strong>回す・見回す</strong>
        <span>画面を1本の指でなぞります</span>
      </div>
    </div>

    <div class="help-row help-row--demo">
      <div class="help-fig help-fig--demo" aria-hidden="true">
        <div class="help-demo help-demo--touch-pinch">
          <div class="help-phone">
            <span class="help-finger help-finger--a"></span>
            <span class="help-finger help-finger--b"></span>
          </div>
          <span class="help-mouse-label">2本指でピンチ</span>
        </div>
      </div>
      <div class="help-row-copy">
        <strong>拡大・縮小</strong>
        <span>2本の指でつまむ／広げます</span>
      </div>
    </div>

    <div class="help-row help-row--demo">
      <div class="help-fig help-fig--demo" aria-hidden="true">
        <div class="help-demo help-demo--touch-pan">
          <div class="help-phone">
            <span class="help-finger help-finger--a"></span>
            <span class="help-finger help-finger--b"></span>
          </div>
          <span class="help-mouse-label">2本指でなぞる</span>
        </div>
      </div>
      <div class="help-row-copy">
        <strong>地図をずらす</strong>
        <span>2本の指で画面を動かします</span>
      </div>
    </div>
  </div>
</section>

<section class="help-section">
  <h3>なにを見るか</h3>
  <div class="help-rows">
    <div class="help-row">
      <div class="help-fig help-fig--mode" aria-hidden="true">
        <span class="help-badge">生活史編</span>
      </div>
      <div class="help-row-copy">
        <strong>生活の記録</strong>
        <span>お店や場所のピンを開き、写真や説明を見ます</span>
      </div>
    </div>
    <div class="help-row">
      <div class="help-fig help-fig--mode" aria-hidden="true">
        <span class="help-badge help-badge--memory">記憶編</span>
      </div>
      <div class="help-row-copy">
        <strong>昔の写真</strong>
        <span>写真ピンを開くと、当時の向きに合わせて表示されます</span>
      </div>
    </div>
  </div>
</section>

<section class="help-section">
  <h3>よく使うボタン</h3>
  <div class="help-rows help-rows--compact">
    <div class="help-row">
      <div class="help-fig help-fig--icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M1.5 19.5 9.2 7.8 12.4 12.4 16 6.5 22.5 19.5H1.5z"/></svg>
      </div>
      <div class="help-row-copy"><strong>概要</strong><span>山谷アーカイブについて</span></div>
    </div>
    <div class="help-row">
      <div class="help-fig help-fig--icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M12 3L2 12h3v8h6v-6h2v6h6v-8h3L12 3z"/></svg>
      </div>
      <div class="help-row-copy"><strong>ホーム</strong><span>全体が見える位置に戻る</span></div>
    </div>
    <div class="help-row">
      <div class="help-fig help-fig--icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M4 5h2v2H4V5zm5 0h11v2H9V5zM4 11h2v2H4v-2zm5 0h11v2H9v-2zM4 17h2v2H4v-2zm5 0h11v2H9v-2z"/></svg>
      </div>
      <div class="help-row-copy"><strong>一覧</strong><span>場所や写真のリスト</span></div>
    </div>
    <div class="help-row">
      <div class="help-fig help-fig--icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M7 3h2v3H7V3zm8 0h2v3h-2V3zM5 6h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zm0 5v9h14v-9H5z"/></svg>
      </div>
      <div class="help-row-copy"><strong>年表</strong><span>山谷地域の歴史</span></div>
    </div>
  </div>
</section>
`;
