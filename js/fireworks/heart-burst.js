/*
Copyright © 2022 NianBroken. All rights reserved.
Github：https://github.com/NianBroken/Firework_Simulator
Gitee：https://gitee.com/nianbroken/Firework_Simulator
本项目采用 Apache-2.0 许可证
简而言之，你可以自由使用、修改和分享本项目的代码，但前提是在其衍生作品中必须保留原始许可证和版权信息，并且必须以相同的许可证发布所有修改过的代码。
*/

"use strict";

/**
 * 爱心烟花（Heart）
 *
 * 形状、疏密、抖动、粒子速度、寿命全部沿用原来的 createHeartBurst + dotStarFactory，
 * 这里只补上"从中间慢慢张开"的一个短暂过程：
 *
 *   爆炸瞬间 —— 整颗心缩在爆心（半径 2%~6%），只是一个小亮团；
 *   之后      —— 所有点共用一个进度，沿"爆心 → 自己原来的位置"等比放大，
 *                即任意时刻的画面都是一颗缩小版的心，而不是放射状的一团散点；
 *   到位      —— 原样交回 dotStarFactory，之后完全由原来的 Spark / Star 接管，
 *                速度、阻力、寿命、拖尾、毛边都和改动前一致。
 *
 * 关键：缩放必须由整颗心统一驱动（每颗点各走各的出发时刻就会把心形撕成散点），
 * 每个点只保留一个随进度衰减的极小偏移，让边缘有点毛感，到 100% 时归零。
 *
 * 收尾方式由 heartShell 每发随机抽一种（crackle / crossette / floral / fallingLeaves），
 * 用的是和普通烟花完全相同的几个效果函数。
 *
 * 渲染：展开中的粒子本体必须和成型后长得一样（Spark 那种小亮点），
 * 所以这里只画一颗 1.6px 的亮点，后面拖一小截淡拖尾——不加光晕、不加白核。
 * 粒子交还引擎之后完全不归这里管。
 */
const HeartBurst = (function initHeartBurst() {
	// ---- 张开时间线（毫秒）----
	// 原节奏是照着普通烟花的星算出来的：
	// 星的初速 = spreadSize / 96，每帧乘 airDrag(0.98)，半径 r(n) = 315 * (1 - 0.98^n)；
	// 心形这边 r(t) = R * (1 - (1 - t/T)^2)，取 T = 1700 时两条曲线基本重合
	// （100ms 处 36.6px vs 35.9px，400ms 处 133px vs 124px）。
	// 现在把整条曲线在时间轴上等比拉长一倍：路径、形状、停点都不变，
	// 只是每一刻的外扩速度正好是原来的一半。
	const GROW_SLOWDOWN = 2; // 外扩速度降为原来的 1/2
	const GROW_BASE = 1700 * GROW_SLOWDOWN; // 整颗心从小到大走完用的时间
	const GROW_VARIATION = 0.14; // 每发烟花自己的节奏浮动（整颗心一起变，不破坏形状）
	const START_RATIO_MIN = 0.02; // 起点：整颗心缩到原来的百分之几
	const START_RATIO_MAX = 0.06;
	const SCATTER = 0.02; // 每个点各自的极小偏移（相对自己到爆心的距离），到终点归零

	// 心形的点数比普通烟花多，二次效果按"触发数量"封顶，
	// 否则整颗心同时炸开会糊成一片，也会明显掉帧
	const DEATH_TRIGGER_CAP = { crackle: 68, crossette: 70, floral: 26, fallingLeaves: 18 };

	const DEATH_EFFECTS = {
		crackle: crackleEffect,
		crossette: crossetteEffect,
		floral: floralEffect,
		fallingLeaves: fallingLeavesEffect,
	};

	const DEATH_SOUNDS = {
		crackle: "crackle",
		crossette: "crackleSmall",
	};

	const hearts = [];
	const pool = [];

	// 开头有点爆炸的冲劲，越往外越慢，最后稳稳停在轮廓上
	function easeOut(progress) {
		const inverse = 1 - progress;
		return 1 - inverse * inverse;
	}

	// 和普通烟花一样：同一个声音只响一次，效果函数直接用现成的
	function resolveDeath(kind) {
		const effect = DEATH_EFFECTS[kind];
		if (!effect) {
			return null;
		}

		let playedSound = false;
		const sound = DEATH_SOUNDS[kind];

		return (star) => {
			if (!playedSound && sound) {
				playedSound = true;
				soundManager.playSound(sound);
			}
			effect(star);
		};
	}

	function spawn(options) {
		const shell = options.shell;
		const originX = options.x;
		const originY = options.y;
		const dotStar = options.dotStar;

		// 形状完全交给原来的采样函数，这里只把点收下来
		const points = [];
		createHeartBurst(
			(point, color, strobe, strobeColor) => {
				points.push({ x: point.x, y: point.y, color, strobe, strobeColor });
			},
			originX,
			originY,
			shell.spreadSize
		);

		const kind = shell.heartDeath;
		const cap = DEATH_TRIGGER_CAP[kind] || 0;
		const deathChance = cap > 0 && points.length ? Math.min(1, cap / points.length) : 0;
		const death = resolveDeath(kind);

		const heart = {
			originX,
			originY,
			time: 0,
			// 整颗心共用一套缩放参数：形状才能始终保持是同一颗心
			startRatio: START_RATIO_MIN + Math.random() * (START_RATIO_MAX - START_RATIO_MIN),
			duration: GROW_BASE * (1 - GROW_VARIATION * 0.5 + Math.random() * GROW_VARIATION),
			dots: [],
			dotStar,
			death,
		};

		for (let index = 0; index < points.length; index += 1) {
			const point = points[index];
			const dot = pool.pop() || {};
			dot.dx = point.x - originX;
			dot.dy = point.y - originY;
			// 每个点只带一个极小的比例差，到成型时衰减为 0，不会把轮廓拉散
			dot.scatter = 1 + (Math.random() * 2 - 1) * SCATTER;
			// 收尾的 7% 里逐个交还（此时离终点不到 2px），避免整颗心在同一帧由厚变薄
			dot.releaseRatio = 0.93 + Math.random() * 0.07;
			dot.point = point;
			dot.death = death && deathChance > 0 && Math.random() < deathChance;
			dot.x = originX + dot.dx * heart.startRatio;
			dot.y = originY + dot.dy * heart.startRatio;
			dot.prevX = dot.x;
			dot.prevY = dot.y;
			dot.visible = false;
			dot.moved = 0;

			heart.dots.push(dot);
		}

		if (heart.dots.length) {
			hearts.push(heart);
		}
	}

	function update(timeStep) {
		if (!hearts.length) {
			return;
		}

		for (let heartIndex = hearts.length - 1; heartIndex >= 0; heartIndex -= 1) {
			const heart = hearts[heartIndex];
			const dots = heart.dots;
			heart.time += timeStep;

			// 统一进度：所有点乘同一个缩放系数，任意时刻都是缩小版的心
			const progress = heart.time / heart.duration;
			const eased = easeOut(Math.min(1, progress));
			const scale = heart.startRatio + (1 - heart.startRatio) * eased;
			const softness = 1 - eased; // 偏移随进度衰减，成型时完全归零

			for (let index = dots.length - 1; index >= 0; index -= 1) {
				const dot = dots[index];

				// 到位：交还给原来的粒子系统，落点就是原来的采样点，交接看不出接缝
				if (progress >= dot.releaseRatio) {
					const point = dot.point;
					heart.dotStar(point, point.color, point.strobe, point.strobeColor, dot.death ? heart.death : null);
					dots.splice(index, 1);
					pool.push(dot);
					continue;
				}

				const ratio = scale * (1 + (dot.scatter - 1) * softness);

				dot.prevX = dot.x;
				dot.prevY = dot.y;
				dot.x = heart.originX + dot.dx * ratio;
				dot.y = heart.originY + dot.dy * ratio;
				dot.visible = true;
				dot.moved = Math.abs(dot.x - dot.prevX) + Math.abs(dot.y - dot.prevY);
			}

			if (!dots.length) {
				hearts.splice(heartIndex, 1);
			}
		}
	}

	// ---- 展开阶段的粒子画法 ----
	// 要点：粒子本体必须和成型后长得一样——成型后就是 Spark 那种小亮点，
	// 所以这里也只画一颗同样大小的亮点，只是它正在飞，后面跟着一小截淡拖尾。
	const TAIL_WIDTH = 1.2; // 拖尾线宽，比粒子本体略细
	const TAIL_ALPHA = 0.55;
	// 拖尾画的是"本帧位移"的末段。速度减半之后本帧位移本身也减半，
	// 这里再把绘制比例从 84% 收到 66%（TAIL_START 从 0.16 提到 0.34），
	// 两处叠加后尾巴长度约为原来的 0.4（约 1/2.5）：线宽、透明度、圆头这些样式一律不变，
	// 头部留白按像素算也和改动前基本一样，只是尾巴更短。
	const TAIL_START = 0.34;
	const DOT_SIZE = 1.6; // 粒子本体 / 静止时的亮点，和成型后的 Spark 点同一量级
	const STILL = 0.6; // 位移小于这个值就当静止，只剩本体不再画拖尾

	// 同一颜色的点攒成一条 path 再 stroke，和引擎里画星的做法一致。
	// fromRatio / toRatio 是沿"本帧位移"的比例：0 = 粒子当前位置，1 = 上一帧位置
	function strokeSegments(context, dots, width, alpha, fromRatio, toRatio) {
		let currentColor = null;

		context.globalAlpha = alpha;
		context.lineWidth = width;
		context.lineCap = "round";
		context.beginPath();

		for (let index = 0; index < dots.length; index += 1) {
			const dot = dots[index];
			if (!dot.visible || dot.moved <= STILL) {
				continue;
			}

			const color = dot.point.color;
			if (color !== currentColor) {
				if (currentColor !== null) {
					context.strokeStyle = currentColor;
					context.stroke();
					context.beginPath();
				}
				currentColor = color;
			}

			const dx = dot.x - dot.prevX;
			const dy = dot.y - dot.prevY;

			context.moveTo(dot.x - dx * fromRatio, dot.y - dy * fromRatio);
			context.lineTo(dot.x - dx * toRatio, dot.y - dy * toRatio);
		}

		if (currentColor !== null) {
			context.strokeStyle = currentColor;
			context.stroke();
		}
	}

	// 粒子本体：一个小亮点（和成型后的 Spark 点一样大）。
	// 拖尾线段会退化成看不见，所以停住的点也靠这个亮点撑着，成型前不会突然变暗
	function fillDots(context, dots, size) {
		let currentColor = null;
		const half = size * 0.5;

		context.globalAlpha = 1;
		context.beginPath();

		for (let index = 0; index < dots.length; index += 1) {
			const dot = dots[index];
			if (!dot.visible) {
				continue;
			}

			const color = dot.point.color;
			if (color !== currentColor) {
				if (currentColor !== null) {
					context.fillStyle = currentColor;
					context.fill();
					context.beginPath();
				}
				currentColor = color;
			}

			context.rect(dot.x - half, dot.y - half, size, size);
		}

		if (currentColor !== null) {
			context.fillStyle = currentColor;
			context.fill();
		}
	}

	function render(mainContext, trailsContext) {
		if (!hearts.length) {
			return;
		}

		const previousAlpha = trailsContext.globalAlpha;
		const previousWidth = trailsContext.lineWidth;
		const previousStroke = trailsContext.strokeStyle;
		const previousCap = trailsContext.lineCap;

		for (let heartIndex = 0; heartIndex < hearts.length; heartIndex += 1) {
			const dots = hearts[heartIndex].dots;

			// 先拖尾（淡），再粒子本体（实），这样亮头压在尾巴上，像一颗颗带尾巴的小火点
			strokeSegments(trailsContext, dots, TAIL_WIDTH, TAIL_ALPHA, TAIL_START, 1);
			fillDots(trailsContext, dots, DOT_SIZE);
		}

		trailsContext.globalAlpha = previousAlpha;
		trailsContext.lineWidth = previousWidth;
		trailsContext.strokeStyle = previousStroke;
		trailsContext.lineCap = previousCap;
	}

	return {
		spawn,
		update,
		render,
	};
})();
