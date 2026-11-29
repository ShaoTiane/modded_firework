"use strict";

(function initFireworksAppConfig(global) {
	const config = {
		storageKey: "cm_fireworks_data",
		storageVersion: "1.0",
		defaultWords: Object.freeze([ "万事如意", "平安喜乐","鹏程万里" ]),
		defaultBackground: Object.freeze({
			// `image` 使用图片地址。`style` 使用完整背景样式。
			mode: "none",
			value: "",
		}),
		// 英文沿用原来的字体组合，中文使用用户选择的字体
		wordEnglishFontFamily: 'Gabriola, "华文琥珀", STHupo, "Segoe Script", cursive',
		wordFontOptions: Object.freeze([
			{ value: "simsun", label: "宋体", stack: 'SimSun, "Songti SC", "STSong", serif' },
			{ value: "fangsong", label: "仿宋", stack: 'FangSong, "STFangsong", "FangSong_GB2312", "Songti SC", serif' },
			{ value: "kaiti", label: "楷体", stack: 'KaiTi, "Kaiti SC", "STKaiti", serif' },
		]),
		// 文字烟花默认字体（仿宋）与帧率显示默认开关
		wordFontDefault: "fangsong",
		showFpsDefault: true,
		// 默认值版本号：调大后，已存在的本地配置会被一次性刷成上面的新默认值
		defaultsRevision: 2,
		wordBurstInterval: 5,
		qualityLevels: Object.freeze({
			low: 1,
			normal: 2,
			high: 3,
		}),
		skyLightingModes: Object.freeze({
			none: 0,
			dim: 1,
			normal: 2,
		}),
		scaleFactorOptions: Object.freeze([0.5, 0.62, 0.75, 0.9, 1.0, 1.5, 2.0]),
		selectors: Object.freeze({
			stageContainer: ".stage-container",
			canvasContainer: ".canvas-container",
			controls: ".controls",
			menu: ".menu",
			menuInnerWrap: ".menu__inner-wrap",
			pauseBtn: ".pause-btn",
			pauseBtnSVG: ".pause-btn use",
			fpsMeter: ".fps-meter",
			soundBtn: ".sound-btn",
			soundBtnSVG: ".sound-btn use",
			shellType: ".shell-type",
			shellTypeLabel: ".shell-type-label",
			shellSize: ".shell-size",
			shellSizeLabel: ".shell-size-label",
			quality: ".quality-ui",
			qualityLabel: ".quality-ui-label",
			skyLighting: ".sky-lighting",
			skyLightingLabel: ".sky-lighting-label",
			scaleFactor: ".scaleFactor",
			scaleFactorLabel: ".scaleFactor-label",
			wordShell: ".word-shell",
			wordShellLabel: ".word-shell-label",
			wordFont: ".word-font",
			wordFontLabel: ".word-font-label",
			wordTextInput: ".word-text-input",
			wordTextLabel: ".word-text-label",
			autoLaunch: ".auto-launch",
			autoLaunchLabel: ".auto-launch-label",
			finaleModeFormOption: ".form-option--finale-mode",
			finaleMode: ".finale-mode",
			finaleModeLabel: ".finale-mode-label",
			hideControls: ".hide-controls",
			hideControlsLabel: ".hide-controls-label",
			showFps: ".show-fps",
			showFpsLabel: ".show-fps-label",
			fullscreenFormOption: ".form-option--fullscreen",
			fullscreen: ".fullscreen",
			fullscreenLabel: ".fullscreen-label",
			longExposure: ".long-exposure",
			longExposureLabel: ".long-exposure-label",
			backgroundFileInput: ".background-file-input",
backgroundFileBtn: ".background-file-btn",
backgroundFileName: ".background-file-name",

			backgroundLabel: ".background-label",
			backgroundClearBtn: ".background-clear-btn",
			backgroundStatus: ".background-status",
			copyrightYear: ".copyright-year",
			helpModal: ".help-modal",
			helpModalOverlay: ".help-modal__overlay",
			helpModalHeader: ".help-modal__header",
			helpModalBody: ".help-modal__body",
			helpModalCloseBtn: ".help-modal__close-btn",
		}),
		helpContent: Object.freeze({
			shellType: {
				header: "烟花类型",
				body: "你要放的烟花类型。选择随机，可以保持当前作品原本的组合节奏。",
			},
			shellSize: {
				header: "烟花大小",
				body: "烟花越大，绽放范围越大，对设备性能的压力也越高。",
			},
			quality: {
				header: "画质",
				body: "画质越高，粒子数量越多。设备吃力时直接降低画质。",
			},
			skyLighting: {
				header: "照亮天空",
				body: "控制烟花爆炸时对背景的照亮强度。",
			},
			scaleFactor: {
				header: "缩放",
				body: "调整观察距离。数值越小，看到的烟花越完整。",
			},
			wordShell: {
				header: "文字烟花",
				body: "默认关闭。开启后，系统会稳定触发文字烟花，不再依赖随机概率。",
			},
			wordText: {
    header: "自定义文字内容",
    body: "输入你想要的文字，多个文字用中文分号；分隔。留空则随机使用默认文字。",
},
			wordFont: {
				header: "烟花字体",
				body: "选择文字烟花使用的中文字体。英文与数字仍使用原来的手写体，字体只影响中文字符。",
			},
			autoLaunch: {
				header: "自动放烟花",
				body: "开启后自动连续放烟花。关闭后只能通过点击屏幕发射。",
			},
			finaleMode: {
				header: "同时放更多的烟花",
				body: "开启后会在自动发射阶段加密节奏。",
			},
			hideControls: {
				header: "隐藏控制按钮",
				body: "隐藏顶部按钮，保留更干净的观看画面。",
			},
			showFps: {
				header: "显示帧率",
				body: "开启后在左上角暂停按钮右侧显示实时帧率，方便判断当前设备是否吃力。",
			},
			fullscreen: {
				header: "全屏",
				body: "切换浏览器全屏模式。",
			},
			longExposure: {
				header: "保留烟花的火花",
				body: "保留更长的拖尾痕迹。",
			},
			background: {
				header: "自定义背景",
				body: "从设备选择一张本地图片作为烟花背景，图片会以铺满画面（cover）的方式显示。",
			},
		}),
		helpNodeMap: Object.freeze({
			shellTypeLabel: "shellType",
			shellSizeLabel: "shellSize",
			qualityLabel: "quality",
			skyLightingLabel: "skyLighting",
			scaleFactorLabel: "scaleFactor",
			wordShellLabel: "wordShell",
			wordFontLabel: "wordFont",
			wordTextLabel: "wordText",
			autoLaunchLabel: "autoLaunch",
			finaleModeLabel: "finaleMode",
			hideControlsLabel: "hideControls",
			showFpsLabel: "showFps",
			fullscreenLabel: "fullscreen",
			longExposureLabel: "longExposure",
			backgroundLabel: "background",
		}),
	};

	global.FireworksAppConfig = Object.freeze(config);
})(window);
