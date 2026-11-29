"use strict";

(function initFireworksAppStore(global) {
	const appConfig = global.FireworksAppConfig;
	const qualityValues = new Set(Object.values(appConfig.qualityLevels).map(String));
	const skyLightingValues = new Set(Object.values(appConfig.skyLightingModes).map(String));
	const scaleFactorValues = new Set(appConfig.scaleFactorOptions.map((value) => value.toFixed(2)));
	const shellSizeValues = new Set(["0", "1", "2", "3", "4", "5"]);
	const wordFontValues = new Set(appConfig.wordFontOptions.map((option) => option.value));
	const legacyStorageKey = "schemaVersion";
	// 字体 / 帧率开关也会被写进 localStorage，只改默认值对老用户不生效。
	// 用这个版本号做一次性迁移：落后时把这两项刷成新默认值，之后用户自己的选择不再被动。
	const defaultsRevisionKey = "cm_fireworks_defaults_revision";

	function isObject(value) {
		return value !== null && typeof value === "object" && !Array.isArray(value);
	}

	function asBoolean(value, fallback) {
		return typeof value === "boolean" ? value : fallback;
	}

	function asString(value, fallback) {
		return typeof value === "string" && value.trim() ? value : fallback;
	}

	function asAllowedString(value, allowedValues, fallback) {
		return allowedValues.has(String(value)) ? String(value) : fallback;
	}

	function asScaleFactor(value, fallback) {
		const parsed = Number(value);
		if (!Number.isFinite(parsed)) {
			return fallback;
		}

		const normalizedValue = parsed.toFixed(2);
		return scaleFactorValues.has(normalizedValue) ? parsed : fallback;
	}

	function normalizeBackground(rawBackground, fallbackBackground, inferConfiguredFromValue = false) {
		const fallback =
			fallbackBackground ||
			({
				mode: "none",
				value: "",
				configured: false,
			});

		if (!isObject(rawBackground)) {
			return { ...fallback };
		}

		const value = typeof rawBackground.value === "string" ? rawBackground.value.trim() : "";
		if (!value) {
			return {
				mode: "none",
				value: "",
				configured: false,
			};
		}

		return {
			mode: rawBackground.mode === "style" ? "style" : "image",
			value,
			configured: typeof rawBackground.configured === "boolean" ? rawBackground.configured : inferConfiguredFromValue,
		};
	}

	function buildDefaultConfig(runtime) {
		let defaultShellSize = "2";
		if (runtime.isDesktop) {
			defaultShellSize = "3";
		} else if (runtime.isHeader) {
			defaultShellSize = "1.2";
		}

		return {
			quality: String(runtime.isHighEndDevice ? appConfig.qualityLevels.high : appConfig.qualityLevels.normal),
			shell: "Random",
			size: defaultShellSize,
			wordShell: false,
			wordShellConfigured: false,
			wordText: "",
			wordFont: appConfig.wordFontDefault,
			showFps: appConfig.showFpsDefault,
			autoLaunch: true,
			finale: true,
			skyLighting: String(appConfig.skyLightingModes.normal),
			hideControls: runtime.isHeader,
			longExposure: false,
			scaleFactor: runtime.defaultScaleFactor,
		};
	}
	function normalizeConfig(rawConfig, defaultConfig) {
		const config = isObject(rawConfig) ? rawConfig : {};
		return {
			quality: asAllowedString(config.quality, qualityValues, defaultConfig.quality),
			shell: asString(config.shell, defaultConfig.shell),
			size: asAllowedString(config.size, shellSizeValues, defaultConfig.size),
			wordShell: asBoolean(config.wordShell, defaultConfig.wordShell),
			wordShellConfigured: asBoolean(config.wordShellConfigured, defaultConfig.wordShellConfigured),
			wordText: asString(config.wordText, defaultConfig.wordText),
			wordFont: asAllowedString(config.wordFont, wordFontValues, defaultConfig.wordFont),
			showFps: asBoolean(config.showFps, defaultConfig.showFps),
			autoLaunch: asBoolean(config.autoLaunch, defaultConfig.autoLaunch),
			finale: asBoolean(config.finale, defaultConfig.finale),
			skyLighting: asAllowedString(config.skyLighting, skyLightingValues, defaultConfig.skyLighting),
			hideControls: asBoolean(config.hideControls, defaultConfig.hideControls),
			longExposure: asBoolean(config.longExposure, defaultConfig.longExposure),
			scaleFactor: asScaleFactor(config.scaleFactor, defaultConfig.scaleFactor),
		};
	}

	function normalizeLegacyWordShellConfig(rawConfig, defaultConfig) {
		return {
			...normalizeConfig(rawConfig, defaultConfig),
			wordShell: false,
			wordShellConfigured: false,
		};
	}

	function createDefaultState(runtime) {
		return {
			paused: true,
			soundEnabled: true,
			menuOpen: false,
			openHelpTopic: null,
			fullscreen: runtime.fullscreen,
			config: buildDefaultConfig(runtime),
			background: {
				mode: "none",
				value: "",
				configured: false,
			},
		};
	}

	function readLegacyState(defaultState) {
		if (localStorage.getItem(legacyStorageKey) !== "1") {
			return defaultState;
		}

		const nextState = {
			...defaultState,
			config: { ...defaultState.config },
		};

		try {
			const rawSize = localStorage.getItem("configSize");
			const parsedSize = typeof rawSize === "string" ? JSON.parse(rawSize) : null;
			const sizeValue = String(parseInt(parsedSize, 10));
			if (shellSizeValues.has(sizeValue)) {
				nextState.config.size = sizeValue;
			}
		} catch (error) {
			localStorage.removeItem("configSize");
		}

		return nextState;
	}

	function readStoredState(defaultState) {
		const stored = readStateFromStorage(defaultState);
		const config = applyRevisedDefaults(stored.config);

		// 迁移结果要立刻写回，否则下次刷新又会读到旧的字体 / 帧率设置
		if (config !== stored.config) {
			persistState({ ...stored, config });
		}

		return {
			...stored,
			config,
		};
	}

	function applyRevisedDefaults(config) {
		let storedRevision = 0;
		try {
			storedRevision = Number(localStorage.getItem(defaultsRevisionKey)) || 0;
		} catch (error) {
			storedRevision = 0;
		}

		if (storedRevision >= appConfig.defaultsRevision) {
			return config;
		}

		try {
			localStorage.setItem(defaultsRevisionKey, String(appConfig.defaultsRevision));
		} catch (error) {
			// 存储不可用时忽略：这一次仍然按新默认值走
		}

		return {
			...config,
			wordFont: appConfig.wordFontDefault,
			showFps: appConfig.showFpsDefault,
		};
	}

	function readStateFromStorage(defaultState) {
		const serializedData = localStorage.getItem(appConfig.storageKey);
		if (!serializedData) {
			return readLegacyState(defaultState);
		}

		try {
			const parsedState = JSON.parse(serializedData);
			if (!isObject(parsedState) || !isObject(parsedState.data)) {
				throw new Error("存储结构无效");
			}

			if (parsedState.schemaVersion === appConfig.storageVersion) {
				return {
					...defaultState,
					config: normalizeConfig(parsedState.data.config, defaultState.config),
					background: normalizeBackground(parsedState.data.background, defaultState.background),
				};
			}

			if (parsedState.schemaVersion === "2.1" || parsedState.schemaVersion === "2.0") {
				return {
					...defaultState,
					config: normalizeLegacyWordShellConfig(parsedState.data.config, defaultState.config),
					background: normalizeBackground(parsedState.data.background, defaultState.background, true),
				};
			}

			if (parsedState.schemaVersion === "1.2" || parsedState.schemaVersion === "1.1") {
				return {
					...defaultState,
					config: normalizeLegacyWordShellConfig(parsedState.data, defaultState.config),
					background: { ...defaultState.background },
				};
			}
		} catch (error) {
			localStorage.removeItem(appConfig.storageKey);
		}

		return readLegacyState(defaultState);
	}

	function persistState(state) {
		localStorage.setItem(
			appConfig.storageKey,
			JSON.stringify({
				schemaVersion: appConfig.storageVersion,
				data: {
					config: state.config,
					background: state.background,
				},
			})
		);
	}

	function createStore(defaultState, shouldLoad) {
		const initialState = shouldLoad ? readStoredState(defaultState) : defaultState;
		return {
			_listeners: new Set(),
			state: initialState,
			setState(nextState) {
				const prevState = this.state;
				this.state = {
					...this.state,
					...nextState,
				};
				this._listeners.forEach((listener) => listener(this.state, prevState));
				persistState(this.state);
			},
			subscribe(listener) {
				this._listeners.add(listener);
				return () => this._listeners.delete(listener);
			},
		};
	}

	global.FireworksAppStore = Object.freeze({
		createDefaultState,
		createStore,
		normalizeBackground,
		normalizeConfig,
	});
})(window);
