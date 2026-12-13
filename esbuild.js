const esbuild = require("esbuild");
const fs = require("node:fs");
const path = require("node:path");

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");

async function buildRenderAssets() {
	const mermaid = await esbuild.build({
		stdin: {
			contents: 'import mermaid from "mermaid"; window.mermaid = mermaid;',
			resolveDir: __dirname,
			sourcefile: "mermaid-runtime.js",
		},
		bundle: true,
		format: "iife",
		platform: "browser",
		minify: true,
		write: false,
	});
	const stylesheetPath = require.resolve("katex/dist/katex.min.css");
	const katexCss = fs
		.readFileSync(stylesheetPath, "utf8")
		.replace(/src:([^;}]+)/g, (_match, sources) => {
			const fontSource = sources.match(
				/url\((['"]?)([^'")]+\.woff2)\1\)\s*format\((['"])woff2\3\)/,
			);
			if (!fontSource) {
				throw new Error("KaTeX stylesheet is missing a WOFF2 font source");
			}
			const font = fs.readFileSync(
				path.join(path.dirname(stylesheetPath), fontSource[2]),
			);
			return `src:url("data:font/woff2;base64,${font.toString("base64")}") format("woff2")`;
		});
	const outputPath = path.join(__dirname, "dist", "render-assets.json");
	const tempPath = `${outputPath}.${process.pid}.tmp`;
	fs.mkdirSync(path.dirname(outputPath), { recursive: true });
	fs.writeFileSync(
		tempPath,
		JSON.stringify({
			mermaidScript: mermaid.outputFiles[0].text,
			katexCss,
		}),
	);
	fs.renameSync(tempPath, outputPath);
}

/**
 * @type {import('esbuild').Plugin}
 */
const esbuildProblemMatcherPlugin = {
	name: "esbuild-problem-matcher",

	setup(build) {
		build.onStart(() => {
			console.log("[watch] build started");
		});
		build.onEnd((result) => {
			result.errors.forEach(({ text, location }) => {
				console.error(`✘ [ERROR] ${text}`);
				console.error(
					`    ${location.file}:${location.line}:${location.column}:`,
				);
			});
			console.log("[watch] build finished");
		});
	},
};

async function main() {
	await buildRenderAssets();
	if (process.argv.includes("--assets-only")) {
		return;
	}
	const ctx = await esbuild.context({
		entryPoints: ["src/extension.ts"],
		bundle: true,
		format: "cjs",
		minify: production,
		sourcemap: !production,
		sourcesContent: false,
		platform: "node",
		outfile: "dist/extension.js",
		external: ["vscode"],
		logLevel: "silent",
		loader: {
			".css": "text", // Load CSS files as text
		},
		plugins: [esbuildProblemMatcherPlugin],
	});
	if (watch) {
		await ctx.watch();
	} else {
		await ctx.rebuild();
		await ctx.dispose();
	}
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
