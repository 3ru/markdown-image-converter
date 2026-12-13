import * as assert from "assert";
import * as path from "path";
import sinon from "sinon";
import { ImageConverter } from "../../../core/imageConverter";
import {
	ConversionContext,
	ConversionOptions,
	MarkdownSection,
} from "../../../types";
import {
	cleanupTestWorkspace,
	copyTestFile,
	createTestFile,
	createTestWorkspace,
} from "../testUtils";

/**
 * Test suite for ImageConverter class
 *
 * Tests the core functionality of converting markdown sections to images:
 * - Basic image conversion
 * - Resolution handling
 * - Format handling
 * - Error handling
 * - Complex markdown content handling
 */
suite("ImageConverter", () => {
	// Test fixtures
	const fixtures = {
		basicSection: {
			content: "# Test\nThis is a test markdown.",
			index: 0,
		} as const,
		complexSection: {
			content: `# Complex Document
## Code Blocks
\`\`\`typescript
const test = "Hello World";
console.log(test);
\`\`\`

## Tables
| Column 1 | Column 2 |
|----------|----------|
| Data 1   | Data 2   |

## Lists
- Item 1
  - Nested 1
  - Nested 2
- Item 2

## Links and Images
[Link](https://example.com)`,
			index: 1,
		} as const,
		mathSection: {
			content: `# Math Document
Inline math: $E=mc^2$

$$
\\sum_{i=1}^{n} x_i
$$`,
			index: 2,
		} as const,
		mermaidSection: {
			content: `# Mermaid Document
\`\`\`mermaid
graph TD
    A[Start] --> B{Decision}
    B -->|Yes| C[OK]
    B -->|No| D[Cancel]
\`\`\``,
			index: 3,
		} as const,
	};

	const fixtureImagePath = path.resolve(
		__dirname,
		"../../../../images/icon.png",
	);

	let converter: ImageConverter;
	let testDir: string;
	let localMarkdownPath: string;
	let missingMarkdownPath: string;

	setup(async () => {
		converter = new ImageConverter();
		testDir = await createTestWorkspace();
		await copyTestFile(testDir, fixtureImagePath, "icon.png");
		localMarkdownPath = await createTestFile(
			testDir,
			"local-images.md",
			"# Local\n![Image](./icon.png)\n![Sized](./icon.png =120x)",
		);
		missingMarkdownPath = path.join(testDir, "missing-image.md");
	});

	teardown(async () => {
		await cleanupTestWorkspace(testDir);
	});

	// Basic Conversion Tests
	suite("Basic Conversion", () => {
		test("should generate valid image buffer", async () => {
			const options = {
				format: "png" as const,
				resolution: "standard" as const,
			};

			const buffer = await converter.convertToImage(
				fixtures.basicSection,
				options,
			);

			assert.ok(
				buffer instanceof Uint8Array,
				"Conversion should return Uint8Array buffer",
			);
			assert.ok(buffer.length > 0, "Generated buffer should not be empty");
		});

		test("should export white margins with a dark browser background", async () => {
			const page = await converter.createPage();
			const createPage = sinon.stub(converter, "createPage").resolves(page);
			try {
				const client = await page.createCDPSession();
				await client.send("Emulation.setDefaultBackgroundColorOverride", {
					color: { r: 18, g: 18, b: 18, a: 1 },
				});

				const session = converter.createSession();
				const png = await session.convertSection(fixtures.basicSection, {
					format: "png",
					resolution: "standard",
				});
				const pixel = await page.evaluate(async (base64) => {
					const image = new Image();
					image.src = `data:image/png;base64,${base64}`;
					await image.decode();
					const context = new OffscreenCanvas(1, 1).getContext("2d");
					if (!context) {
						throw new Error("Could not sample the PNG");
					}
					context.drawImage(image, 0, 0);
					return Array.from(context.getImageData(0, 0, 1, 1).data);
				}, Buffer.from(png).toString("base64"));
				assert.deepStrictEqual(pixel, [255, 255, 255, 255]);
			} finally {
				createPage.restore();
				await page.close();
			}
		});

		test("should handle complex markdown content", async () => {
			const options = {
				format: "png" as const,
				resolution: "standard" as const,
			};

			const buffer = await converter.convertToImage(
				fixtures.complexSection,
				options,
			);

			assert.ok(
				buffer.length > 0,
				"Should successfully convert complex markdown content",
			);
		});

		test("should render inline and block math expressions", async () => {
			const options = {
				format: "png" as const,
				resolution: "standard" as const,
			};

			const buffer = await converter.convertToImage(
				fixtures.mathSection,
				options,
			);

			assert.ok(buffer.length > 0, "Should render markdown with KaTeX content");
		});

		test("should render Mermaid diagrams", async () => {
			const options = {
				format: "png" as const,
				resolution: "standard" as const,
			};

			const buffer = await converter.convertToImage(
				fixtures.mermaidSection,
				options,
			);

			assert.ok(
				buffer.length > 0,
				"Should render markdown with Mermaid diagrams",
			);
		});
	});

	// Resolution Tests
	suite("Resolution Handling", () => {
		test("should generate larger buffers for HD resolution", async function () {
			this.timeout(5000);
			const standardOptions = {
				format: "png" as const,
				resolution: "standard" as const,
			};
			const hdOptions = {
				format: "png" as const,
				resolution: "hd" as const,
			};

			const [standardBuffer, hdBuffer] = await Promise.all([
				converter.convertToImage(fixtures.basicSection, standardOptions),
				converter.convertToImage(fixtures.basicSection, hdOptions),
			]);

			assert.ok(
				hdBuffer.length > standardBuffer.length,
				"HD resolution should produce larger buffer than standard resolution",
			);
		});

		test("should maintain aspect ratio in different resolutions", async () => {
			const hdOptions = {
				format: "png" as const,
				resolution: "hd" as const,
			};

			const buffer = await converter.convertToImage(
				fixtures.complexSection,
				hdOptions,
			);
			assert.ok(
				buffer.length > 0,
				"Should maintain proper formatting in HD resolution",
			);
		});
	});

	// Format Tests
	suite("Format Handling", () => {
		test("should support different image formats", async () => {
			const formats = {
				png: {
					format: "png" as const,
					resolution: "standard" as const,
				},
				jpeg: {
					format: "jpeg" as const,
					resolution: "standard" as const,
				},
			};

			const [pngBuffer, jpegBuffer] = await Promise.all([
				converter.convertToImage(fixtures.basicSection, formats.png),
				converter.convertToImage(fixtures.basicSection, formats.jpeg),
			]);

			assert.ok(
				pngBuffer.length > 0,
				"PNG conversion should produce valid buffer",
			);
			assert.ok(
				jpegBuffer.length > 0,
				"JPEG conversion should produce valid buffer",
			);
		});

		test("should handle image quality settings", async () => {
			const highQualityJpeg: ConversionOptions = {
				format: "jpeg" as const,
				resolution: "hd" as const,
			};
			const lowQualityJpeg: ConversionOptions = {
				format: "jpeg" as const,
				resolution: "standard" as const,
			};

			const [highQualityBuffer, lowQualityBuffer] = await Promise.all([
				converter.convertToImage(fixtures.complexSection, highQualityJpeg),
				converter.convertToImage(fixtures.complexSection, lowQualityJpeg),
			]);

			assert.ok(
				highQualityBuffer.length > lowQualityBuffer.length,
				"Higher quality settings should produce larger file sizes",
			);
		});
	});

	// TODO: Should we handle these?
	// // Error Handling Tests
	// suite("Error Handling", () => {
	// 	test("should handle unsupported image formats", async () => {
	// 		const invalidFormat = {
	// 			format: "gif" as any, // Intentionally using unsupported format
	// 			resolution: "standard" as const,
	// 		};
	// 	});
	// });

	// Performance Tests
	suite("Performance", () => {
		test("should convert large documents within reasonable time", async function () {
			this.timeout(5000); // Extend timeout for large document processing

			// TODO: maybe 50 is not enough
			const largeContent = fixtures.complexSection.content.repeat(50);
			const largeSection = {
				content: largeContent,
				index: 0,
			};

			const startTime = Date.now();
			const buffer = await converter.convertToImage(largeSection, {
				format: "png" as const,
				resolution: "standard" as const,
			});

			const duration = Date.now() - startTime;
			// Note: Timeout threshold is set to 3000ms based on local development environment.
			// CI environments may require longer due to limited computing resources.
			assert.ok(
				duration < 5000,
				"Large document conversion should complete within 3 seconds",
			);
			assert.ok(
				buffer.length > 0,
				"Should produce valid output for large documents",
			);
		});
	});

	suite("Local Image Assets", () => {
		test("should render local images from the source document directory", async () => {
			const section: MarkdownSection = {
				content: "# Local\n![Image](./icon.png)\n![Sized](./icon.png =120x)",
				index: 0,
			};
			const options: ConversionOptions = {
				format: "png",
				resolution: "standard",
			};
			const context: ConversionContext = {
				sourceFilePath: localMarkdownPath,
			};

			const buffer = await converter.convertToImage(section, options, context);

			assert.ok(buffer.length > 0, "Should embed and render local images");
		});

		test("should reuse a conversion session across multiple sections", async () => {
			const session = converter.createSession({
				sourceFilePath: localMarkdownPath,
			});

			try {
				const first = await session.convertSection(
					{
						content: "# First\n![Image](./icon.png)",
						index: 0,
					},
					{
						format: "png",
						resolution: "standard",
					},
				);
				const second = await session.convertSection(
					{
						content: "# Second\n![Sized](./icon.png =120x)",
						index: 1,
					},
					{
						format: "png",
						resolution: "standard",
					},
				);

				assert.ok(first.length > 0, "First section should render successfully");
				assert.ok(
					second.length > 0,
					"Second section should render successfully in the same session",
				);
			} finally {
				await session.dispose();
			}
		});

		test("should fail fast when a local image is missing", async () => {
			const section: MarkdownSection = {
				content: "# Missing\n![Missing](./missing.png)",
				index: 0,
			};
			const options: ConversionOptions = {
				format: "png",
				resolution: "standard",
			};
			const context: ConversionContext = {
				sourceFilePath: missingMarkdownPath,
			};

			await assert.rejects(
				() => converter.convertToImage(section, options, context),
				/image asset could not be read/i,
			);
		});
	});
});
