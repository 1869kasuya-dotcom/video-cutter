/*
 * 英語ページの文章
 * 左が app.js の日本語、右が英語。{0} には値が入る。
 */
'use strict';

(() => {
  const parts = (n) => (n === 1 ? '1 part' : `${n} parts`);

  window.TEXT = {
    // 画質
    そのまま: 'Original',
    元の画質: 'same quality',
    動きや細部も残す: 'Keeps every detail',
    きれい: 'High',
    小さな文字や資料: 'Slides, small text',
    標準: 'Standard',
    'AI・文字起こし': 'AI, transcripts',
    軽い: 'Light',
    本数を少なく: 'Fewest parts',
    この形式では使えません: 'Not for this format',
    このブラウザでは使えません: 'Not in this browser',

    // 長さ・本数
    '{0}時間{1}分': '{0} hr {1} min',
    '{0}時間': '{0} hr',
    '{0}分{1}秒': '{0} min {1} sec',
    '{0}分': '{0} min',
    '{0}秒': '{0} sec',
    '約{0}本': (n) => `~${parts(n)}`,
    '約<b>{0}本</b>に分かれます': (n) => `About <b>${parts(n)}</b>`,
    '（1本 約{0}）': ', {0} each',
    '本数が多めです。「{0}」なら約{1}本になります。1本の上限を上げても減らせます。':
      'That is a lot of parts. “{0}” would make about {1}. A larger size limit also helps.',
    '本数が多めです。1本の上限を上げると減らせます。':
      'That is a lot of parts. A larger size limit makes fewer.',
    ほか: 'Other',
    Gmailに: 'for Gmail',
    Claudeに: 'for Claude',
    ChatGPTに: 'for ChatGPT',
    自分で決める: 'your choice',

    // 動画を読み込む
    動画を選ぶ: 'Choose a video',
    '長い動画は、準備に少し時間がかかります': 'Long videos take a moment to prepare',
    'mp4・movなどが使えます': 'MP4, MOV and more',
    '動画を読み込んでいます…': 'Loading your video…',
    'この形式は読み込めません。mp4かmovに書き出してから選び直してください。':
      'This format cannot be opened. Please export it as MP4 or MOV and try again.',
    '動画の映像が見つかりませんでした。': 'No video track was found in this file.',
    '動画の長さを読み取れませんでした。ファイルが壊れている可能性があります。':
      'The length could not be read. The file may be damaged.',
    'この動画の圧縮方式（{0}）は、このブラウザでは扱えません。普通のmp4に書き出すか、パソコンのChromeでお試しください。':
      'This browser cannot handle this video codec ({0}). Please export a regular MP4, or try Chrome on a computer.',
    不明: 'unknown',
    'この動画を読み込めませんでした。ファイルが壊れているか、対応していない形式です。':
      'This video could not be loaded. The file may be damaged or in an unsupported format.',
    '音声の形式を読み取れないため、映像だけになります。':
      'The audio format cannot be read, so the parts will have no sound.',
    'この動画の音声（{0}）は圧縮すると消えます。音声が必要なら「そのまま」を選んでください。':
      'The audio ({0}) will be lost if you compress. Choose “Original” to keep the sound.',
    'HDRで撮影された動画です。圧縮すると色が薄く見えることがあります。色を優先するなら「そのまま」を選んでください。':
      'This is an HDR video. Colors may look washed out after compression. Choose “Original” to keep them.',
    'このブラウザではこの動画を圧縮できないため、「そのまま」で切り分けます。圧縮したい場合は、iPhoneのSafariかパソコンのChrome・Edgeをお試しください。':
      'This browser cannot compress this video, so it will be split as is. To compress it, try Safari on iPhone, or Chrome or Edge on a computer.',

    // 切り分ける
    分ける: 'Split',
    最初から分ける: 'Start over',
    '準備しています…': 'Getting ready…',
    切れる位置を調べています: 'Finding places to cut',
    '{0}本目を作っています': 'Making part {0}',
    '（残り 約{0}）': ' (about {0} left)',
    '続きから始めています…': 'Picking up where it stopped…',
    '{0}%｜{1}': '{0}% | {1}',
    '0%｜{0}': '0% | {0}',
    動画の切り分け: 'Video Splitter',
    '{0}本に分けました': (n) => `Done: ${parts(n)}`,
    '{0}本まで分けました': (n) => `${parts(n)} so far`,
    '短く切れない場面だけ圧縮しました。':
      'Only the scenes that could not be cut shorter were compressed.',
    '音声は変換できなかったため、映像だけになっています。':
      'The audio could not be converted, so the parts have no sound.',
    '途中で処理が続かなかったため、一部は「{0}」で作りました。':
      'Some parts were made in “{0}” quality because processing kept failing.',

    // うまくいかないとき
    'うまく進まなかったため、方法を変えて試しています…': 'That did not work. Trying another way…',
    '（画質を一段下げます）': '(one step lower quality)',
    '元の動画を読めなくなりました。動画を選び直してください。':
      'The original video can no longer be read. Please choose it again.',
    'この動画は選んだ画質で処理できませんでした。別の画質でお試しください。':
      'This video could not be processed at that quality. Please try another one.',
    '切れる位置が見つかりませんでした。別の画質でお試しください。':
      'No place to cut was found. Please try another quality.',
    '切れ目が少ない動画のため、{0}MB以下では切れない場面があります。上限を上げてください。':
      'This video has few places to cut, so some parts cannot fit under {0} MB. Please raise the limit.',
    '指定した容量に収まりませんでした。上限を上げてください。':
      'The parts did not fit the size limit. Please raise it.',
    'メモリを空けるため、{0}の所で一時停止しました。下の動画を保存してから「続きを作る」を押してください（下の一覧は空になります）。':
      'Paused at {0} to free up memory. Save the parts below, then press “make the rest”. The list below will be cleared.',
    '中止しました。': 'Stopped.',
    'できた分は保存できます。': 'You can save the parts that are done.',
    '処理の途中で止まりました。メモリ不足の可能性があります。続けて止まる場合は、軽めの画質にするか、パソコンでお試しください。':
      'Processing stopped, possibly because of low memory. If it keeps happening, choose a lighter quality or use a computer.',
    'この端末では、選んだ画質での圧縮がうまくいきませんでした。':
      'This device could not compress at the quality you chose.',
    'ここまでの分は、先に保存してください。': 'Please save the finished parts first.',
    '「画質そのままで続ける」を押すと、圧縮せずに切り分けます。':
      'Press “Continue without compressing” to split it as is.',
    '保存後に「続きを作る」を押すと、続きから再開します。':
      'After saving, press “make the rest” to continue.',
    'それでも進まないときは、下の「うまくいかないときは」をご覧ください。':
      'If it still does not work, see “What if it does not work?” below.',
    画質そのままで続ける: 'Continue without compressing',
    '保存したので、続きを作る': 'All saved – make the rest',

    // 前回の続き
    '前回作った{0}本が残っています': (n) => `${parts(n)} left from last time`,
    '前回は「{0}」の{1}まで進んでいました。残っている分を保存してから、同じ動画を選ぶと続きから作れます。':
      'Last time, “{0}” was done up to {1}. Save the parts below, then choose the same video to continue.',
    '{0}の続きから作れます。': 'You can continue from {0}.',
    '先に、残っている動画を保存してください。': 'Please save the remaining parts first.',
    '同じ動画を選んで、続ける': 'Choose the same video to continue',

    // 保存する
    保存: 'Save',
    保存する: 'Save',
    '残り{0}本を保存': 'Save the other {0}',
    'すべて保存（mp4）': 'Save all (MP4)',
    'まとめて保存（ZIP）': 'Save all as ZIP',
    できたZIPを保存: 'Save the ZIP',
    '✓ 保存済み': '✓ Saved',
    '{0}を保存': 'Save {0}',
    '{0} 〜 {1}　{2}': '{0} – {1}\u2003{2}',
    別の動画を選ぶ: 'Choose another video',
    '保存画面で「ビデオを保存」を選ぶと、写真アプリに入ります。':
      'Choose “Save Video” on the next screen to put it in the Photos app.',
    '準備ができました。もう一度ボタンを押すと、保存画面が開きます。':
      'Ready. Press the button again to open the save screen.',
    'あと{0}本あります。もう一度ボタンを押すと、続きを保存できます。':
      '{0} more to go. Press the button again to save the rest.',
    'すべて保存しました。': 'Everything is saved.',
    'ZIPを作っています…（{0}/{1}）': 'Making the ZIP… ({0}/{1})',
    'ZIPができました（{0}）。': 'The ZIP is ready ({0}).',
    'ZIPを作れませんでした。mp4を1本ずつ保存してください。':
      'The ZIP could not be made. Please save the MP4 files one by one.',
    'まだ保存していない動画があります。分け直すと消えます。':
      'Some parts are not saved yet. Splitting again will remove them.',
    '作った動画を消しました。': 'The parts were deleted.',
    'この画面では保存できませんでした。ブラウザで開き直してお試しください。':
      'Saving did not work here. Please open this page in your browser and try again.',
    'この表示では保存機能が使えません。共有されたClaudeのページでは保存できないことがあるため、HTMLファイル版を使ってください。':
      'Saving is not available in this view. Please open the site directly in your browser.',
    '保存の確認が続いたため、少し待ってからもう一度押してください。':
      'Too many save requests. Please wait a moment and try again.',
    'ファイルが大きすぎてこのアプリでは保存できません。mp4を1本ずつ保存してください。':
      'The file is too large to save in this app. Please save the MP4 files one by one.',

    // 画面を離れたとき・通知
    '終わるまで、この画面を開いたままにしてください': 'Keep this page open until it is done',
    '別のタブを見ていても、進みます': 'It keeps going while you use other tabs',
    '離れると止まりますが、戻れば続きから始めます。':
      'It stops if you leave, and picks up when you come back.',
    'ほかの画面に移ると、止まることがあります。': 'It may stop if you switch to another app.',
    'このタブは閉じないでください。': 'Just do not close this tab.',
    終わったら知らせる: 'Notify me when done',
    '✓ 終わったら知らせます': '✓ You will be notified',
    'お知らせをやめました。': 'Notification turned off.',
    '通知は、ブラウザの設定で止められています。切り分けは、このまま続きます。':
      'Notifications are blocked in your browser settings. Splitting continues.',
    '通知は、まだ許可されていません。': 'Notifications are not allowed yet.',
    'この端末では、通知を出せませんでした。切り分けは、このまま続きます。':
      'Notifications do not work on this device. Splitting continues.',
    '{0}本できた所で止まりました': (n) => `Stopped after ${parts(n)}`,
    切り分けが止まりました: 'Splitting stopped',
    '画面に戻って、保存してください。': 'Go back to the page to save them.',
    '画面に戻って、確かめてください。': 'Go back to the page to check.',

    // コマンド
    コピーしました: 'Copied',
    '選択しました。コピーしてください': 'Selected. Please copy it.',
  };
})();
