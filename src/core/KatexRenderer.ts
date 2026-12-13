import katex from "katex";
import { parse } from "node-html-parser";
import { renderAssets } from "./renderAssets";
import type { RenderPass, RenderPipelineContext } from "./renderPipeline";

const DEFAULT_KATEX_MACROS = {
	"\\RR": "\\mathbb{R}",
} as const;

/**
 * Replaces Zenn's embed-katex placeholders with static KaTeX HTML and inlines
 * the KaTeX stylesheet so exported images render deterministically offline.
 */
export class KatexRenderer implements RenderPass {
	public readonly name = "katex";

	public render(html: string): string {
		const document = parse(html, {
			comment: true,
		});

		for (const embedElement of document.querySelectorAll("embed-katex")) {
			const expression = embedElement.textContent.trim();
			const displayMode = embedElement.getAttribute("display-mode") === "1";
			const renderedKatex = katex.renderToString(expression, {
				displayMode,
				macros: DEFAULT_KATEX_MACROS,
				strict: false,
				throwOnError: false,
			});

			embedElement.set_content(renderedKatex);
		}

		return document.toString();
	}

	public transformHtml(
		html: string,
		_context: RenderPipelineContext,
	): Promise<string> | string {
		return this.render(html);
	}

	public getStyles(_context?: RenderPipelineContext): string {
		return renderAssets.katexCss;
	}
}
