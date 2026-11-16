// @ts-expect-error site-provided and not installed here, so it has no types
import type { StyleDictionary, TDocumentDefinitions } from "pdfmake/interfaces";
// @ts-expect-error site-provided and not installed here, so it has no types
import htmlToPdfmake from "html-to-pdfmake";
import type { Html } from "@starches/templates";
import type { RenderedGroup, RenderedPage, Value } from "@starches/templates/runtime";
import { markdownToSafeHtml } from "../../../utils/safe-html.js";
import type { AssetRecord, ImageInput } from "../../../context/record.js";
import { formatValues } from "../../../utils/field-values.js";

export interface PdfImage {
    dataUrl: string;
    alt: string;
    name: string;
}

// Column count for grouped fields (fields with repeated labels).
// Labels not listed here default to a single stacked column.
const groupedFieldColumns: Record<string, number> = {
    'Lot on Plan': 3,
};

// Default styles matching the page design, adjust these for any HTML elements in the content
const defaultStyles = {
    b: { bold: true },
    strong: { bold: true },
    i: { italics: true },
    em: { italics: true },
    u: { decoration: 'underline' as const },
    a: { color: '#1976d2', decoration: 'underline' as const },
    p: { fontSize: 11, color: '#444444', margin: [12, 0, 0, 0] as [number, number, number, number] },
    h1: { fontSize: 18, color: '#19315a', margin: [12, 6, 0, 4] as [number, number, number, number] },
    h2: { fontSize: 16, color: '#19315a', margin: [12, 5, 0, 3] as [number, number, number, number] },
    h3: { fontSize: 14, color: '#19315a', margin: [12, 4, 0, 2] as [number, number, number, number] },
    h4: { fontSize: 12, color: '#19315a', margin: [12, 3, 0, 2] as [number, number, number, number] },
    ul: { fontSize: 11, color: '#444444', margin: [24, 2, 0, 0] as [number, number, number, number] },
    ol: { fontSize: 11, color: '#444444', margin: [24, 2, 0, 0] as [number, number, number, number] },
    li: { fontSize: 11, color: '#444444' },
};

// Convert HTML to pdfmake content
function htmlToContent(html: string): any {
    if (!html.trim()) return [];
    return htmlToPdfmake(html, { defaultStyles });
}

function getImageDimensions(dataUrl: string): Promise<{ width: number; height: number }> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            resolve({ width: img.width, height: img.height });
        };
        img.onerror = (err) => {
            reject(err);
        };
        img.src = dataUrl;
    });
}

function blockToContent(block: Html): any[] {
    const converted = htmlToContent(block.html);
    return Array.isArray(converted) ? converted : [converted];
}

function valueToContent(value: Value): any {
    if (value.kind !== 'markdown') return { text: value.text };
    const converted = htmlToContent(markdownToSafeHtml(value.text));
    return Array.isArray(converted) ? { stack: converted } : converted;
}

// One group as the asset page shows it: a header, then its text and HTML, then its fields as label: value rows.
async function groupToContent(group: RenderedGroup): Promise<any[]> {
    const fields: { label: string; value: any }[] = [];
    const plainTextParts: any[] = [];
    for (const row of group.rows) {
        for (const item of row) {
            if (item.type === 'html') {
                plainTextParts.push(...blockToContent(item));
                continue;
            }
            const { values } = await formatValues(item);
            if (item.type === 'text') {
                plainTextParts.push(...values.map(valueToContent));
                continue;
            }
            for (const value of values) fields.push({ label: item.label, value: valueToContent(value) });
        }
    }
    if (fields.length === 0 && plainTextParts.length === 0) return [];

    const content: any[] = [];
    content.push({
        table: {
            widths: ['*'],
            body: [[{ text: group.title, style: 'sectionHeader', fillColor: '#f5f5f5' }]]
        },
        layout: {
            hLineWidth: (i: number, node: any) => (i === node.table.body.length) ? 1 : 0,
            vLineWidth: () => 0,
            hLineColor: () => '#dddddd',
            paddingTop: () => 10,
            paddingBottom: () => 10,
            paddingLeft: () => 12,
            paddingRight: () => 12
        },
        margin: [0, 15, 0, 10]
    });

    // Section content (no labels)
    for (const item of plainTextParts) {
        content.push(item);
    }

    // Group consecutive fields with the same label
    const groupedFields: { label: string; values: any[] }[] = [];
    for (const field of fields) {
        const last = groupedFields[groupedFields.length - 1];
        if (last && last.label === field.label) {
            last.values.push(field.value);
        } else {
            groupedFields.push({ label: field.label, values: [field.value] });
        }
    }

    // Field content (label: value pairs)
    for (const group of groupedFields) {
        if (group.values.length > 1 && group.label in groupedFieldColumns) {
            // Multi-value group: one label, values in columns
            const cols = groupedFieldColumns[group.label];
            const rows: any[][] = [];
            for (let i = 0; i < group.values.length; i += cols) {
                const row = [];
                for (let j = 0; j < cols; j++) {
                    const val = group.values[i + j];
                    row.push(val ? { ...val, style: 'fieldValue' } : { text: '' });
                }
                rows.push(row);
            }
            content.push({
                columns: [
                    { text: group.label + ':', width: 140, style: 'fieldLabel' },
                    {
                        table: {
                            widths: Array(cols).fill('*'),
                            body: rows
                        },
                        layout: 'noBorders'
                    }
                ],
                margin: [12, 8, 12, 0]
            });
        } else {
            for (const val of group.values) {
                content.push({
                    columns: [
                        { text: group.label + ':', width: 140, style: 'fieldLabel' },
                        { ...val, style: 'fieldValue' }
                    ],
                    margin: [12, 8, 12, 0]
                });
            }
        }
    }
    return content;
}

/** The record's rendered page plan as a pdfmake document: the title, then each section and its groups, then the images. */
export async function contentToPdf(page: RenderedPage, title: string, images?: PdfImage[]): Promise<TDocumentDefinitions> {
    const content: any[] = [];

    // Document title
    content.push({ text: title, style: 'documentTitle' });

    for (const section of page.sections) {
        const blocks: any[] = [];
        for (const block of section.blocks) {
            blocks.push(...(block.type === 'group' ? await groupToContent(block) : blockToContent(block)));
        }
        if (blocks.length === 0) continue;
        content.push({ text: section.title, style: 'pageSection', margin: [0, 20, 0, 0] });
        content.push(...blocks);
    }

    // Image sections at the end of the document
    if (images && images.length > 0) {
        const illustrations = images.filter(img => !img.name.toLowerCase().includes('map'));
        const boundaryMaps = images.filter(img => img.name.toLowerCase().includes('map'));

        for (const { heading, items } of [
            { heading: 'Illustrations', items: illustrations },
            { heading: 'Boundary Maps', items: boundaryMaps }
        ]) {
            if (items.length === 0) continue;

            content.push({
                text: heading,
                style: 'sectionHeader',
                pageBreak: 'before' as const,
                margin: [0, 0, 0, 10]
            });

            for (const img of items) {
                const {width, height} = await getImageDimensions(img.dataUrl);
                const isLandscape = width >= height;
                const sizing = isLandscape ? { width: 400 } : { height: 500 };
                content.push({
                    image: img.dataUrl,
                    ...sizing,
                    alignment: 'center' as const,
                    margin: [0, 5, 0, 2]
                });
                content.push({
                    text: img.alt,
                    style: 'imageCaption',
                    alignment: 'center' as const,
                    margin: [0, 0, 0, 15]
                });
            }
        }
    }

    const styles: StyleDictionary = {
        documentTitle: {
            fontSize: 18,
            bold: true,
            color: '#19315a',
            margin: [0, 0, 0, 8]
        },
        pageSection: {
            fontSize: 16,
            bold: true,
            color: '#19315a'
        },
        sectionHeader: {
            fontSize: 14,
            bold: true,
            color: '#19315a'
        },
        fieldLabel: {
            bold: true,
            fontSize: 11,
            color: '#333333'
        },
        fieldValue: {
            fontSize: 11,
            color: '#444444'
        },
        imageCaption: {
            fontSize: 10,
            italics: true,
            color: '#666666'
        }
    };

    return { content, styles };
}

async function fetchImageAsDataUrl(url: string): Promise<string> {
    const response = await fetch(url);
    const blob = await response.blob();
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

function loadScript(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
        if (document.querySelector(`script[src="${src}"]`)) {
            resolve();
            return;
        }
        const script = document.createElement('script');
        script.src = src;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error(`Failed to load ${src}`));
        document.head.appendChild(script);
    });
}

async function ensurePdfMake(): Promise<any> {
    if (!(window as any).pdfMake) {
        await loadScript('/js/pdfmake.min.js');
        await loadScript('/js/vfs_fonts.js');
    }
    return (window as any).pdfMake;
}

async function loadPdfImages(assetImages: ImageInput[]): Promise<PdfImage[]> {
    const images = await Promise.all(
        assetImages.map(async (img) => {
            try {
                const dataUrl = await fetchImageAsDataUrl((img.previewUrl || img.originalUrl)!);
                return { dataUrl, alt: img.alt, name: img.name } as PdfImage;
            } catch {
                return null;
            }
        })
    );
    return images.filter((img): img is PdfImage => img !== null);
}

/** Builds the record's PDF and downloads it; pdfmake itself loads from /js on the first call. */
export async function downloadRecordPdf(record: AssetRecord): Promise<void> {
    const [pdfMake, pdfImages] = await Promise.all([ensurePdfMake(), loadPdfImages(record.images)]);
    const pdf = await contentToPdf(record.content!, record.title, pdfImages);
    pdfMake.createPdf(pdf).download(`${record.title}.pdf`);
}
