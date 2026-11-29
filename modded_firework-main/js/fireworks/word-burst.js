/*
Copyright © 2022 NianBroken. All rights reserved.
Github：https://github.com/NianBroken/Firework_Simulator
Gitee：https://gitee.com/nianbroken/Firework_Simulator
本项目采用 Apache-2.0 许可证
简而言之，你可以自由使用、修改和分享本项目的代码，但前提是在其衍生作品中必须保留原始许可证和版权信息，并且必须以相同的许可证发布所有修改过的代码。
*/

"use strict";

/**
 * 文字烟花
 *
 * 三个阶段：
 *   1. 生长：所有粒子从爆心向外张开，文字逐渐变大；
 *      这段只显示其中一部分粒子，可见比例跟随面积的平方增长，
 *      所以文字很小和很大时，肉眼看到的疏密程度是一样的。
 *   2. 成型：长满的当帧立刻进入散开，中间没有任何停留。
 *   3. 散开：每个点变成一颗真正的烟花星粒子（Star），但初速只沿
 *      "字心 → 该点"的方向、且与距离成正比，于是整篇文字是**等比例向外张开**，
 *      字形在这个过程中始终保得住（不会随机四散炸开），
 *      粒子的寿命在散开窗口里错开，文字像被逐渐烧掉那样一点点淡出。
 *
 * 时间线与这发烟花同步：烟花爆炸的同时文字开始生长，
 * "生长 + 散开"的总时长直接按 shell.starLife 换算（略长一点点），
 * 所以烟花自己的星粒子熄灭时，文字也几乎同时散尽。
 *
 * 粒子表现（颜色、拖尾、第二颜色、频闪、glitter 火花、燃尽效果）
 * 全部由触发它的那发烟花（Shell）提供，和这发烟花的粒子完全一致。
 *
 * 字形：只描边不填充（镂空），线宽只有笔画宽度的几分之一，
 * 每条笔画中间都留着一道明显的空腔，粒子沿轮廓稀疏排布。
 */
const WordBurst = (function initWordBurst() {
	// ---- 时间线：整篇文字的寿命取自这发烟花的星寿命 ----
	// 生长约占一半、散开约占六成，合起来 ≈ 这发烟花的星寿命，
	// 于是烟花自己的星粒子熄灭时，文字也正好散尽（极端烟花的时长做上下夹取，
	// 保证文字既看得清生长过程，又不会比烟花本身活得久太多）。
	const GROW_RATIO = 0.62;
	const DISPERSE_RATIO = 0.62;
	const MIN_GROW = 750;
	const MAX_GROW = 1600;
	const MIN_DISPERSE = 750;
	const MAX_DISPERSE = 2400;

	const MIN_SCALE = 0.04;
	// 粒子在生长过程中的渐显跨度（占生长进度的比例）
	const REVEAL_SPAN = 0.12;
	const WOBBLE_AMP = 1;
	const WOBBLE_SPEED = 0.0024;
	const PARTICLE_SIZE = 3;
	const ALPHA_LEVELS = 10;
	const PI_2 = Math.PI * 2;

	// 粒子数量：采样格子相对基础步长的倍数，约等于上一版点数的一半
	const DENSITY_FACTOR = 2.2;
	// 点阵的随机抖动幅度（相对格子边长），让轮廓不至于太规整
	const POINT_JITTER = 0.3;
	// 散开过程中整篇文字的放大比例：字形不变，只是缓慢向外张开、变稀
	const DISPERSE_EXPAND = 0.3;
	// 每个点在散开窗口里"熄灭"的时机（占窗口的比例），错开成一段而不是齐刷刷消失
	const DISPERSE_LIFE_MIN = 0.58;
	const DISPERSE_LIFE_MAX = 1;

	// 文字的点数比一发烟花多得多，如果每个点都触发燃尽效果会瞬间卡成幻灯片，
	// 所以按各效果的开销给出触发数量上限，让整篇文字收尾时新增的粒子总量
	// 大致等于一发同类烟花本身产生的量
	const SECONDARY_TRIGGER_CAP = { crackle: 80, crossette: 400, floral: 60, fallingLeaves: 30 };

	const dots = [];
	const pool = [];
	const latticeCache = new Map();

	const trailBuckets = [];
	const coreBuckets = [];
	for (let index = 0; index <= ALPHA_LEVELS; index += 1) {
		trailBuckets.push([]);
		coreBuckets.push([]);
	}

	const colorGroups = new Map();
	const measureCanvas = document.createElement("canvas");
	const measureContext = measureCanvas.getContext("2d");

	function smoothStep(value) {
		return value * value * (3 - 2 * value);
	}

	function hasCjk(text) {
		return /[\u2E80-\u9FFF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/.test(text);
	}

	// 中文用用户选择的字体，英文/数字保留原来使用的字体
	function resolveFontStack(text) {
		if (!hasCjk(text)) {
			return appConfig.wordEnglishFontFamily;
		}

		const options = appConfig.wordFontOptions;
		const selected = store.state.config.wordFont;
		for (let index = 0; index < options.length; index += 1) {
			if (options[index].value === selected) {
				return options[index].stack;
			}
		}

		return options[0].stack;
	}

	function measureTextWidth(text, stack, fontSize) {
		measureContext.font = `${fontSize}px ${stack}`;
		return measureContext.measureText(text).width;
	}

	// 字号跟随烟花大小，让文字和烟花保持同一量级
	function resolveFontSize(text, stack, spreadSize) {
		const referenceWidth = measureTextWidth(text, stack, 100);
		const maxWidth = Math.min(spreadSize * 1.12, stageW * 0.84);
		if (!referenceWidth || !maxWidth) {
			return 96;
		}

		const size = (maxWidth / referenceWidth) * 100;
		return Math.max(32, Math.min(size, 190));
	}

	/**
	 * 把文字描边后采样成点阵。
	 * 采样用网格：每个 cell 里最多取一个点（取最靠近格心的那个），
	 * 于是点距天然均匀 —— 既不会在笔画密集处堆成一坨，也不会出现空档。
	 * 笔画本身是一圈很细的轮廓线，所以相邻两个轮廓（笔画两侧）仍然各自成串，
	 * 中间留着一条空腔，镂空感就是这么来的。
	 */
	function buildLattice(text, stack, fontSize, cell) {
		const limitSquared = Math.pow(cell * 0.45, 2);
		const canvas = document.createElement("canvas");
		const context = canvas.getContext("2d");
		const font = `${fontSize}px ${stack}`;

		context.font = font;
		const textWidth = Math.ceil(context.measureText(text).width);
		const padding = Math.ceil(fontSize * 0.5);
		const width = Math.max(4, textWidth + padding * 2);
		const height = Math.max(4, Math.ceil(fontSize * 1.9));

		canvas.width = width;
		canvas.height = height;

		context.font = font;
		context.textAlign = "center";
		context.textBaseline = "middle";
		context.lineJoin = "round";
		context.lineCap = "round";
		// 只描边不填充 = 镂空字形；线宽比笔画本身细得多，笔画中间留出明显的空腔
		context.lineWidth = Math.max(1.2, Math.min(3.2, fontSize * 0.014));
		context.strokeStyle = "#ffffff";
		context.strokeText(text, width / 2, height / 2);

		const data = context.getImageData(0, 0, width, height).data;
		const points = [];

		for (let cellY = 0; cellY < height; cellY += cell) {
			const endY = Math.min(height, cellY + cell);
			for (let cellX = 0; cellX < width; cellX += cell) {
				const endX = Math.min(width, cellX + cell);
				const centerX = cellX + cell * 0.5;
				const centerY = cellY + cell * 0.5;

				let bestX = -1;
				let bestY = -1;
				let bestScore = Infinity;

				for (let y = cellY; y < endY; y += 1) {
					for (let x = cellX; x < endX; x += 1) {
						if (data[(y * width + x) * 4 + 3] <= 40) {
							continue;
						}

						const dx = x - centerX;
						const dy = y - centerY;
						const score = dx * dx + dy * dy;
						if (score < bestScore) {
							bestScore = score;
							bestX = x;
							bestY = y;
						}
					}
				}

				// 笔画只从格子边上擦过时不取点：避免点数被"格子接触面积"虚增
				if (bestX >= 0 && bestScore <= limitSquared) {
					points.push({ x: bestX, y: bestY });
				}
			}
		}

		if (!points.length) {
			return { points: [], cell };
		}

		let minX = Infinity;
		let maxX = -Infinity;
		let minY = Infinity;
		let maxY = -Infinity;
		for (let index = 0; index < points.length; index += 1) {
			const point = points[index];
			if (point.x < minX) minX = point.x;
			if (point.x > maxX) maxX = point.x;
			if (point.y < minY) minY = point.y;
			if (point.y > maxY) maxY = point.y;
		}

		const centerX = (minX + maxX) / 2;
		const centerY = (minY + maxY) / 2;
		for (let index = 0; index < points.length; index += 1) {
			const point = points[index];
			point.x -= centerX;
			point.y -= centerY;
		}

		return { points, cell };
	}

	// 点太多时放大采样格重新采样，保证总量受控
	function getLattice(text, stack, fontSize, cell, maxDots) {
		const sizeKey = Math.round(fontSize / 2) * 2;
		const cacheKey = `${text}|${stack}|${sizeKey}|${cell}|${maxDots}`;

		let lattice = latticeCache.get(cacheKey);
		if (!lattice) {
			lattice = buildLattice(text, stack, sizeKey, cell);

			if (lattice.points.length > maxDots) {
				const biggerCell = Math.min(14, Math.ceil(cell * Math.sqrt(lattice.points.length / maxDots)));
				if (biggerCell > cell) {
					lattice = buildLattice(text, stack, sizeKey, biggerCell);
				}
			}

			if (latticeCache.size > 48) {
				latticeCache.clear();
			}
			latticeCache.set(cacheKey, lattice);
		}

		return lattice;
	}

	// 逐点取色：数组颜色两个都混用，"random" 每个点各自随机（和烟花星粒子一样）
	function pickColor(shell) {
		let color = shell.color;

		if (Array.isArray(color)) {
			color = color[(Math.random() * color.length) | 0];
		}

		if (!color || color === "random") {
			return randomColor({ limitWhite: true });
		}

		// Ghost / Willow / Falling Leaves 的星粒子本身是透明的（只靠火花显形），
		// 文字若照搬会看不见，所以这几种统一用金色呈现，火花的颜色仍然取自烟花
		if (color === INVISIBLE) {
			return COLOR.Gold;
		}

		return color;
	}

	/**
	 * 文字的时间线，直接对齐这发烟花自己的星寿命：
	 * 烟花爆炸的同一刻文字开始生长，"生长 + 散开" = 烟花的星寿命，
	 * 于是烟花熄灭时文字也正好散尽。
	 */
	function resolveTimeline(shell) {
		const starLife = Number(shell.starLife) || 1200;
		const variation = Number(shell.starLifeVariation) || 0.125;
		// 这发烟花星粒子的平均寿命，就是整篇文字应有的总长度
		const rawLife = starLife * (1 + variation * 0.5);
		const grow = Math.max(MIN_GROW, Math.min(MAX_GROW, rawLife * GROW_RATIO));
		const disperse = Math.max(MIN_DISPERSE, Math.min(MAX_DISPERSE, rawLife * DISPERSE_RATIO));

		return { grow, disperse, total: grow + disperse };
	}

	// 这段文字燃尽时要用的"烟花身份"：燃尽效果 + 拖尾火花 + 初速/寿命
	function resolveWordStyle(shell, dotCount) {
		const death = typeof shell.resolveDeathHandler === "function" ? shell.resolveDeathHandler() : null;
		const glitter = typeof shell.resolveGlitterConfig === "function" ? shell.resolveGlitterConfig() : null;
		const timeline = resolveTimeline(shell);

		let effect = null;
		if (shell.crackle) {
			effect = "crackle";
		} else if (shell.crossette) {
			effect = "crossette";
		} else if (shell.floral) {
			effect = "floral";
		} else if (shell.fallingLeaves) {
			effect = "fallingLeaves";
		}

		// 让整篇文字燃尽时产生的二次效果总量和一发烟花相当
		let deathChance = 0;
		if (effect) {
			deathChance = Math.min(1, SECONDARY_TRIGGER_CAP[effect] / Math.max(1, dotCount));
		}

		// 文字的点数远多于一发烟花的星粒子，拖尾火花按比例降频，
		// 这样整篇文字喷出的火花密度和这发烟花本身一样
		const shellStarCount = Number(shell.starCount);

		// 星粒子的速度按 drag 逐帧衰减，先换算成"整段散开过程中一共能走出多远"，
		// 再反推初速：速度 = 系数 × 到字心的距离，
		// 于是每个点走出的距离都与其半径成正比 —— 整篇文字等比例张开，字形不变。
		const frames = Math.max(1, timeline.disperse / 16.667);
		const drag = Star.airDrag;
		const travel = (1 - Math.pow(drag, frames)) / (1 - drag);

		return {
			shell,
			death,
			glitter,
			deathChance,
			timeline,
			expandRate: DISPERSE_EXPAND / Math.max(1, travel),
			sparkScale: shellStarCount > 0 ? Math.max(1, dotCount / shellStarCount) : 1,
			applyStyle:
				typeof shell.applyStarStyle === "function"
					? (star, starDeath) => shell.applyStarStyle(star, starDeath, glitter)
					: null,
		};
	}

	/**
	 * 一个点成长为真正的烟花星粒子，之后完全交给烟花引擎。
	 * 初速只沿"字心 → 该点"的方向、且与距离成正比，所以整篇文字是等比例向外张开，
	 * 字形在整个散开过程中始终保得住，而不是随机四散炸开。
	 * 寿命在散开窗口里错开，文字是被一点点烧掉、渐渐消失的。
	 */
	function release(dot, style) {
		const speed = style.expandRate * dot.radius * dot.speedJitter;
		const life = style.timeline.disperse * dot.lifeRatio;

		const star = Star.add(dot.x, dot.y, dot.color, dot.angle, speed, life);

		if (style.applyStyle) {
			style.applyStyle(star, dot.death ? style.death : null);
		} else {
			star.onDeath = dot.death ? style.death : null;
		}

		if (star.sparkFreq && style.sparkScale > 1) {
			star.sparkFreq *= style.sparkScale;
			star.sparkTimer = Math.random() * star.sparkFreq;
		}
	}

	function spawn(options) {
		const text = String((options && options.text) || "").trim();
		if (!text) {
			return;
		}

		const shell = (options && options.shell) || {};
		const originX = options.x;
		const originY = options.y;
		const spreadSize = shell.spreadSize || 360;
		const stack = resolveFontStack(text);
		const fontSize = resolveFontSize(text, stack, spreadSize);

		// 采样间距跟着字号走：大字的笔画长，格子可以大一些；小字要密一点才不会断线
		const baseStep = fontSize >= 176 ? 4 : 3;
		// 格子越大粒子越稀；这里大约是上一版点数的一半（笔画两侧的轮廓仍然各自成串）
		const cell = Math.max(4, Math.round(baseStep * DENSITY_FACTOR) + (isLowQuality ? 1 : 0));
		const maxDots = isLowQuality ? 600 : isNormalQuality ? 1000 : 1500;

		const lattice = getLattice(text, stack, fontSize, cell, maxDots);
		const points = lattice.points;

		if (!points.length) {
			return;
		}

		const style = resolveWordStyle(shell, points.length);
		// 抖动幅度跟随采样格子：轮廓有一点点毛边，但不会把笔画的空腔糊住
		const jitter = Math.max(0.5, lattice.cell * POINT_JITTER);

		for (let index = 0; index < points.length; index += 1) {
			const point = points[index];
			const dot = pool.pop() || {};
			const offsetX = point.x + (Math.random() - 0.5) * 2 * jitter;
			const offsetY = point.y + (Math.random() - 0.5) * 2 * jitter;

			dot.x0 = originX;
			dot.y0 = originY;
			dot.ox = offsetX;
			dot.oy = offsetY;
			dot.x = originX;
			dot.y = originY;
			dot.prevX = originX;
			dot.prevY = originY;
			dot.t = -Math.random() * 120;
			dot.alpha = 0;
			dot.style = style;
			dot.color = pickColor(shell);
			// 散开方向只取"字心 → 该点"，速度与距离成正比 → 整篇文字等比例张开
			dot.radius = Math.hypot(offsetX, offsetY);
			dot.angle = Math.atan2(offsetX, offsetY) + (Math.random() - 0.5) * 0.12;
			// 轻微的速度扰动，避免看起来像一次死板的缩放
			dot.speedJitter = 0.82 + Math.random() * 0.38;
			// 燃尽时机在散开窗口里错开，文字是一点点被烧掉而不是齐刷刷消失
			dot.lifeRatio = DISPERSE_LIFE_MIN + Math.random() * (DISPERSE_LIFE_MAX - DISPERSE_LIFE_MIN);
			dot.growDuration = style.timeline.grow;
			dot.death = style.deathChance > 0 && Math.random() < style.deathChance;
			// 可见阈值：按面积的平方根分布，于是任意时刻的可见比例 ≈ 当前面积的占比
			dot.revealAt = Math.sqrt(Math.random() * 0.9);
			dot.wobblePhase = Math.random() * PI_2;
			dot.wobbleSpeed = WOBBLE_SPEED * (0.7 + Math.random() * 0.7);

			dots.push(dot);
		}
	}

	function update(timeStep) {
		if (!dots.length) {
			return;
		}

		for (let index = dots.length - 1; index >= 0; index -= 1) {
			const dot = dots[index];
			dot.t += timeStep;
			dot.prevX = dot.x;
			dot.prevY = dot.y;

			const progress = dot.t <= 0 ? 0 : Math.min(1, dot.t / dot.growDuration);
			// 大部分是匀速：一直到长满之前都在扩张，不会出现"定格"的停顿
			const eased = smoothStep(progress) * 0.35 + progress * 0.65;
			const scale = MIN_SCALE + (1 - MIN_SCALE) * eased;
			const wobbleX = Math.sin(dot.wobblePhase + dot.t * dot.wobbleSpeed) * WOBBLE_AMP;
			const wobbleY = Math.cos(dot.wobblePhase * 1.7 + dot.t * dot.wobbleSpeed * 1.3) * WOBBLE_AMP;

			dot.x = dot.x0 + (dot.ox + wobbleX) * scale;
			dot.y = dot.y0 + (dot.oy + wobbleY) * scale;
			// 文字还小时只显示一部分点，视觉密度始终和长满时差不多
			dot.alpha = Math.min(1, (eased - dot.revealAt) / REVEAL_SPAN) * 0.95;

			if (progress >= 1) {
				// 长满的当帧直接消散，中间不停顿
				release(dot, dot.style);
				dots.splice(index, 1);
				dot.style = null;
				pool.push(dot);
			}
		}
	}

	function groupByColor(bucket) {
		colorGroups.clear();
		for (let index = 0; index < bucket.length; index += 1) {
			const dot = bucket[index];
			let group = colorGroups.get(dot.color);
			if (!group) {
				group = [];
				colorGroups.set(dot.color, group);
			}
			group.push(dot);
		}
		return colorGroups;
	}

	// 与 Star 的画法一致：彩色拖尾线段
	function drawTrails(context, bucket, alpha) {
		const groups = groupByColor(bucket);
		context.globalAlpha = alpha;
		context.lineWidth = PARTICLE_SIZE;
		context.lineCap = "round";

		groups.forEach((group, color) => {
			context.strokeStyle = color;
			context.beginPath();
			for (let index = 0; index < group.length; index += 1) {
				const dot = group[index];
				context.moveTo(dot.x, dot.y);
				context.lineTo(dot.prevX, dot.prevY);
			}
			context.stroke();
		});
	}

	// 与 Star 的画法一致：main 画布上的白色核心
	function drawCores(context, bucket, alpha) {
		context.globalAlpha = alpha;
		context.strokeStyle = COLOR.White;
		context.lineWidth = 1;
		context.lineCap = "butt";
		context.beginPath();

		for (let index = 0; index < bucket.length; index += 1) {
			const dot = bucket[index];
			let dx = (dot.x - dot.prevX) * 1.6;
			let dy = (dot.y - dot.prevY) * 1.6;
			if (Math.abs(dx) + Math.abs(dy) < 0.6) {
				dx = 0;
				dy = -0.9;
			}
			context.moveTo(dot.x, dot.y);
			context.lineTo(dot.x - dx, dot.y - dy);
		}

		context.stroke();
	}

	function render(mainContext, trailsContext) {
		if (!dots.length) {
			return;
		}

		for (let index = 0; index <= ALPHA_LEVELS; index += 1) {
			trailBuckets[index].length = 0;
			coreBuckets[index].length = 0;
		}

		for (let index = 0; index < dots.length; index += 1) {
			const dot = dots[index];
			const level = Math.min(ALPHA_LEVELS, Math.max(0, Math.round(dot.alpha * ALPHA_LEVELS)));
			if (!level) {
				continue;
			}

			trailBuckets[level].push(dot);
			coreBuckets[level].push(dot);
		}

		const previousTrailAlpha = trailsContext.globalAlpha;
		const previousTrailWidth = trailsContext.lineWidth;
		const previousTrailStroke = trailsContext.strokeStyle;
		const previousTrailCap = trailsContext.lineCap;

		for (let level = 1; level <= ALPHA_LEVELS; level += 1) {
			const bucket = trailBuckets[level];
			if (!bucket.length) {
				continue;
			}
			drawTrails(trailsContext, bucket, level / ALPHA_LEVELS);
		}

		trailsContext.globalAlpha = previousTrailAlpha;
		trailsContext.lineWidth = previousTrailWidth;
		trailsContext.strokeStyle = previousTrailStroke;
		trailsContext.lineCap = previousTrailCap;

		const previousAlpha = mainContext.globalAlpha;
		const previousStroke = mainContext.strokeStyle;
		const previousWidth = mainContext.lineWidth;
		const previousCap = mainContext.lineCap;

		for (let level = 1; level <= ALPHA_LEVELS; level += 1) {
			const bucket = coreBuckets[level];
			if (!bucket.length) {
				continue;
			}
			drawCores(mainContext, bucket, (level / ALPHA_LEVELS) * 0.9);
		}

		mainContext.globalAlpha = previousAlpha;
		mainContext.strokeStyle = previousStroke;
		mainContext.lineWidth = previousWidth;
		mainContext.lineCap = previousCap;
	}

	return {
		spawn,
		update,
		render,
	};
})();
