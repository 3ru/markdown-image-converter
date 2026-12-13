interface RenderAssets {
	readonly mermaidScript: string;
	readonly katexCss: string;
}

export const renderAssets: RenderAssets =
	require("../../dist/render-assets.json");
