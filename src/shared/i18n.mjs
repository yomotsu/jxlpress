export const LOCALES = [ 'ja', 'en' ];

export const MESSAGES = {
	ja: {
		'about.title': 'JXLPress について',
		'menu.file': 'ファイル',
		'menu.file.addImages': '画像を追加…',
		'menu.file.addClipboard': 'クリップボードから画像を追加',
		'menu.file.openRecent': '最近使った項目',
		'menu.file.selectAll': 'すべて選択',
		'menu.file.removeSelected': '選択した画像を削除',
		'menu.file.removeAll': 'すべての画像を削除',
		'menu.file.quit': '終了',
		'menu.recent.none': '（なし）',
		'menu.recent.clear': '履歴を消去',
		'menu.edit': '編集',
		'menu.edit.undo': '元に戻す',
		'menu.edit.redo': 'やり直す',
		'menu.edit.cut': '切り取り',
		'menu.edit.copy': 'コピー',
		'menu.window': 'ウィンドウ',
		'menu.help': 'ヘルプ',
		'menu.help.checkUpdates': 'アップデートを確認…',
		'menu.help.licenses': 'ライセンス',
		'menu.choose.files': 'ファイルを選択…',
		'menu.choose.folder': 'フォルダを選択…',
		'dialog.imagesFilter': 'Images',
		'about.version': 'バージョン',
		'about.versionValue': 'バージョン {version}',
		'about.description': '画像を JPEG XL に変換するアプリ',
		'about.licenses': 'ライセンス',
		'about.repository': 'GitHub',
		'toolbar.add': '画像を追加',
		'toolbar.clearDone': '完了済みを削除',
		'toolbar.clearAll': 'すべて消去',
		'empty.title': '画像かフォルダをここにドロップ',
		'empty.subtitle': 'PNG / JPEG / GIF / WebP / AVIF / HEIC / PPM など。',
		'empty.subtitleWeb': 'PNG / JPEG / GIF / WebP / AVIF / HEIC など。',
		'files.selectAll': '全件を選択',
		'files.columnFile': 'ファイル',
		'files.columnInputSize': '元サイズ',
		'files.columnJxl': 'JXL',
		'files.columnRatio': '比率',
		'files.columnStatus': '状態',
		'engine.missing': '変換エンジン（cjxl）が見つかりません。アプリを再インストールしてください。',
		'button.cancel': '中止',
		'convert.button': '変換',
		'convert.count': '変換（{count}）',
		'preview.aria': 'プレビュー',
		'preview.zoomOut': '縮小',
		'preview.zoomIn': '拡大',
		'preview.fit': '全体',
		'button.close': '閉じる',
		'preview.loading': '生成中…',
		'preview.jxlAlt': 'JXL デコード結果',
		'preview.originalAlt': '元画像',
		'preview.divider': '比較位置',
		'preview.legendOriginal': '左: 元画像',
		'preview.legendJxl': '右: JXL',
		'settings.quality': '画質',
		'distance.hint': '小さいほど高画質。0 = ロスレス、1 = 視覚的ロスレス。推奨 1〜3。',
		'lossless.label': 'ロスレス（Distance 0）',
		'effort.hint': '大きいほど遅いが高効率。既定 7。変換速度を許容できるなら 10 推奨。',
		'advanced.title': '詳細オプション',
		'alphaDistance.placeholder': '0（既定）',
		'option.auto': '自動',
		'option.forceVarDct': 'VarDCT 強制',
		'option.forceModular': 'Modular 強制',
		'option.offZero': '0（オフ）',
		'option.off': 'オフ',
		'option.on': 'オン',
		'option.defaultZero': '0（既定）',
		'epf.label': 'EPF（エッジ保存フィルタ）',
		'threads.label': 'スレッド数',
		'option.progressive': 'プログレッシブ',
		'option.forceContainer': 'コンテナ形式を強制',
		'metadata.title': 'メタデータ',
		'metadata.preserveExif': 'EXIF を引き継ぐ',
		'metadata.removeXmp': 'XMP を削除',
		'metadata.removeJumbf': 'JUMBF を削除',
		'metadata.exifWarning': 'AVIF / BMP / ICO の入力は EXIF を引き継げません。',
		'arguments.label': '追加の cjxl 引数',
		'arguments.placeholder': '例: --codestream_level=10 -x color_space=sRGB',
		'output.title': '出力',
		'outputMode.download': 'ダウンロード',
		'outputMode.same': '元と同じ場所',
		'outputMode.folder': '指定フォルダ',
		'output.saveZip': 'すべて ZIP で保存',
		'output.none': '未選択',
		'button.choose': '選択',
		'conflict.label': '同名ファイルがある場合',
		'conflict.rename': '別名で保存（-1, -2…）',
		'conflict.overwrite': '上書き',
		'conflict.skip': 'スキップ',
		'settings.reset': '設定を初期値に戻す',
		'webNotice.privacy': '画像はブラウザ内で処理され、送信されません。',
		'webNotice.desktopSpeed': 'デスクトップ版は 2〜5 倍速く変換できます。',
		'web.downloadDesktop': 'デスクトップ版のダウンロード',
		'web.licenses': 'ライセンス',
		'row.select': 'この項目を選択',
		'row.preview': 'プレビュー',
		'row.reveal': 'フォルダで表示',
		'row.download': 'ダウンロード',
		'row.remove': 'リストから削除',
		'status.waiting': '待機',
		'status.running': '変換中',
		'status.done': '完了',
		'status.skipped': 'スキップ',
		'status.error': 'エラー',
		'status.cancelled': '中止',
		'notice.jpegOnly': 'JPEG はロスレス再圧縮されるため Distance / Effort は使いません',
		'notice.jpegMixed': 'JPEG は自動でロスレス再圧縮されます（Distance / Effort は JPEG 以外に適用）',
		'summary.progress': '{done} / {total} 完了 · 合計 {inputSize} → {outputSize}{ratio}',
		'preview.djxlUnavailable': 'djxl が見つからないためプレビューできません。',
		'engine.cjxlUnavailable': 'cjxl が見つかりません。',
		'preview.settingsTooltip': '設定した内容でプレビュー',
		'thumbnail.image': '画像',
		'error.addFiles': 'ファイルを追加できません: {error}',
		'error.clipboardEmpty': 'クリップボードに画像がありません',
		'error.clipboardAdd': 'クリップボードから追加できません: {error}',
		'error.imageLoad': '画像を読み込めませんでした。',
		'error.previewClosed': 'プレビューは閉じられました。',
		'error.originalLoad': '元画像の読み込みに失敗しました。',
		'error.previewFailed': 'プレビューを生成できませんでした。',
		'preview.jpegSettings': 'JPEG ロスレス変換',
		'preview.losslessSettings': 'ロスレス · e {effort}',
		'preview.distanceSettings': 'd {distance} · e {effort}',
		'preview.meta': '{inputSize} → {outputSize}{ratio} · {seconds} 秒',
		'output.selectFolder': '出力先フォルダを選択してください。',
		'error.saveZip': 'ZIP を保存できません: {error}',
		'error.chooseFolder': '出力先フォルダを選択できません: {error}',
		'update.available': '新しいバージョンがあります',
		'update.title': 'JXLPress {version}（{url}）',
		'error.initialize': '初期化エラー: {error}',
	},
	en: {
		'about.title': 'About JXLPress',
		'menu.file': 'File',
		'menu.file.addImages': 'Add Images…',
		'menu.file.addClipboard': 'Add Images from Clipboard',
		'menu.file.openRecent': 'Open Recent',
		'menu.file.selectAll': 'Select All',
		'menu.file.removeSelected': 'Remove Selected Images',
		'menu.file.removeAll': 'Remove All Images',
		'menu.file.quit': 'Quit',
		'menu.recent.none': '(None)',
		'menu.recent.clear': 'Clear Menu',
		'menu.edit': 'Edit',
		'menu.edit.undo': 'Undo',
		'menu.edit.redo': 'Redo',
		'menu.edit.cut': 'Cut',
		'menu.edit.copy': 'Copy',
		'menu.window': 'Window',
		'menu.help': 'Help',
		'menu.help.checkUpdates': 'Check for Updates…',
		'menu.help.licenses': 'Licenses',
		'menu.choose.files': 'Choose Files…',
		'menu.choose.folder': 'Choose Folder…',
		'dialog.imagesFilter': 'Images',
		'about.version': 'Version',
		'about.versionValue': 'Version {version}',
		'about.description': 'Convert images to JPEG XL',
		'about.licenses': 'Licenses',
		'about.repository': 'GitHub',
		'toolbar.add': 'Add Images',
		'toolbar.clearDone': 'Remove Completed',
		'toolbar.clearAll': 'Clear All',
		'empty.title': 'Drop images or folders here',
		'empty.subtitle': 'PNG / JPEG / GIF / WebP / AVIF / HEIC / PPM and more.',
		'empty.subtitleWeb': 'PNG / JPEG / GIF / WebP / AVIF / HEIC and more.',
		'files.selectAll': 'Select all files',
		'files.columnFile': 'File',
		'files.columnInputSize': 'Original',
		'files.columnJxl': 'JXL',
		'files.columnRatio': 'Ratio',
		'files.columnStatus': 'Status',
		'engine.missing': 'The conversion engine (cjxl) was not found. Reinstall the app.',
		'button.cancel': 'Cancel',
		'convert.button': 'Convert',
		'convert.count': 'Convert ({count})',
		'preview.aria': 'Preview',
		'preview.zoomOut': 'Zoom Out',
		'preview.zoomIn': 'Zoom In',
		'preview.fit': 'Fit',
		'button.close': 'Close',
		'preview.loading': 'Generating…',
		'preview.jxlAlt': 'Decoded JXL',
		'preview.originalAlt': 'Original image',
		'preview.divider': 'Comparison position',
		'preview.legendOriginal': 'Left: Original',
		'preview.legendJxl': 'Right: JXL',
		'settings.quality': 'Quality',
		'distance.hint': 'Lower values mean higher quality. 0 = lossless, 1 = visually lossless. Recommended: 1–3.',
		'lossless.label': 'Lossless (Distance 0)',
		'effort.hint': 'Higher values compress better but take longer to encode. Default: 7. Use 10 if encoding time is not a concern.',
		'advanced.title': 'Advanced Options',
		'alphaDistance.placeholder': '0 (default)',
		'option.auto': 'Auto',
		'option.forceVarDct': 'Force VarDCT',
		'option.forceModular': 'Force Modular',
		'option.offZero': '0 (Off)',
		'option.off': 'Off',
		'option.on': 'On',
		'option.defaultZero': '0 (Default)',
		'epf.label': 'EPF (Edge-Preserving Filter)',
		'threads.label': 'Threads',
		'option.progressive': 'Progressive',
		'option.forceContainer': 'Force container format',
		'metadata.title': 'Metadata',
		'metadata.preserveExif': 'Keep EXIF',
		'metadata.removeXmp': 'Remove XMP',
		'metadata.removeJumbf': 'Remove JUMBF',
		'metadata.exifWarning': 'EXIF cannot be preserved from AVIF, BMP, or ICO inputs.',
		'arguments.label': 'Additional cjxl arguments',
		'arguments.placeholder': 'Example: --codestream_level=10 -x color_space=sRGB',
		'output.title': 'Output',
		'outputMode.download': 'Download',
		'outputMode.same': 'Same as source',
		'outputMode.folder': 'Choose folder',
		'output.saveZip': 'Save All as ZIP',
		'output.none': 'None selected',
		'button.choose': 'Choose',
		'conflict.label': 'If a file already exists',
		'conflict.rename': 'Save with a new name (-1, -2…)',
		'conflict.overwrite': 'Overwrite',
		'conflict.skip': 'Skip',
		'settings.reset': 'Reset Settings',
		'webNotice.privacy': 'Images are processed in your browser and are never uploaded.',
		'webNotice.desktopSpeed': 'The desktop app converts 2–5× faster.',
		'web.downloadDesktop': 'Download the desktop app',
		'web.licenses': 'Licenses',
		'row.select': 'Select this item',
		'row.preview': 'Preview',
		'row.reveal': 'Show in Folder',
		'row.download': 'Download',
		'row.remove': 'Remove from List',
		'status.waiting': 'Waiting',
		'status.running': 'Converting',
		'status.done': 'Done',
		'status.skipped': 'Skipped',
		'status.error': 'Error',
		'status.cancelled': 'Cancelled',
		'notice.jpegOnly': 'JPEG files are recompressed losslessly, so Distance and Effort do not apply.',
		'notice.jpegMixed': 'JPEG files are recompressed losslessly. Distance and Effort apply to other formats.',
		'summary.progress': '{done} / {total} complete · Total {inputSize} → {outputSize}{ratio}',
		'preview.djxlUnavailable': 'Preview is unavailable because djxl was not found.',
		'engine.cjxlUnavailable': 'cjxl was not found.',
		'preview.settingsTooltip': 'Preview with current settings',
		'thumbnail.image': 'Image',
		'error.addFiles': 'Could not add files: {error}',
		'error.clipboardEmpty': 'No image found on the clipboard.',
		'error.clipboardAdd': 'Could not add images from the clipboard: {error}',
		'error.imageLoad': 'Could not load the image.',
		'error.previewClosed': 'The preview was closed.',
		'error.originalLoad': 'Could not load the original image.',
		'error.previewFailed': 'Could not generate the preview.',
		'preview.jpegSettings': 'JPEG lossless conversion',
		'preview.losslessSettings': 'Lossless · e {effort}',
		'preview.distanceSettings': 'd {distance} · e {effort}',
		'preview.meta': '{inputSize} → {outputSize}{ratio} · {seconds} sec',
		'output.selectFolder': 'Choose an output folder.',
		'error.saveZip': 'Could not save the ZIP: {error}',
		'error.chooseFolder': 'Could not choose an output folder: {error}',
		'update.available': 'A new version is available',
		'update.title': 'JXLPress {version} ({url})',
		'error.initialize': 'Initialization error: {error}',
	},
};

let currentLocale = 'ja';

export function resolveLocale( candidates ) {

	const firstCandidate = candidates?.[ 0 ];

	if ( typeof firstCandidate === 'string' && firstCandidate.toLowerCase().startsWith( 'ja' ) ) {

		return 'ja';

	}

	return 'en';

}

export function setLocale( locale ) {

	currentLocale = LOCALES.includes( locale ) ? locale : 'en';

}

export function getLocale() {

	return currentLocale;

}

export function t( key, params = {} ) {

	let message;
	const values = params ?? {};

	if ( Object.prototype.hasOwnProperty.call( MESSAGES[ currentLocale ], key ) ) {

		message = MESSAGES[ currentLocale ][ key ];

	} else if ( Object.prototype.hasOwnProperty.call( MESSAGES.en, key ) ) {

		message = MESSAGES.en[ key ];

	} else {

		message = key;

	}

	return message.replace( /\{(\w+)\}/g, ( placeholder, name ) => {

		if ( ! Object.prototype.hasOwnProperty.call( values, name ) ) {

			return placeholder;

		}

		return String( values[ name ] );

	} );

}
