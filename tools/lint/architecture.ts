import { dirname, resolve } from "node:path";
import { definePlugin, defineRule } from "vite-plus/lint/plugins";
import type { Context, ESTree } from "vite-plus/lint/plugins";
import { TEST_ONLY_MODULES, WORKSPACE_SCOPE, confinedModules, layers } from "./layers.ts";
import type { LayerName } from "./layers.ts";

const LAYER_PATH = /[/\\](packages|apps)[/\\]([^/\\]+)[/\\]/;
const TEST_FILE = /[/\\]tests?[/\\]|\.test\.tsx?$/;

function isLayerName(value: string): value is LayerName {
  return Object.hasOwn(layers, value);
}

/** Which layer a file belongs to, judged from its path (packages/<name>/ or apps/<name>/). */
export function layerOfPath(filename: string): LayerName | undefined {
  const match = LAYER_PATH.exec(filename);
  if (match === null) {
    return undefined;
  }
  const [, kind, name] = match;
  if (kind === undefined || name === undefined) {
    return undefined;
  }
  const found = Object.entries(layers).find(([, layer]) => layer.dir === `${kind}/${name}`);
  return found !== undefined && isLayerName(found[0]) ? found[0] : undefined;
}

/** Problem with one import specifier, or undefined when the import respects the architecture. */
export function violationOf(filename: string, specifier: string): string | undefined {
  const from = layerOfPath(filename);
  for (const [prefix, allowed] of Object.entries(confinedModules)) {
    const matches = prefix.endsWith("/")
      ? specifier.startsWith(prefix)
      : specifier === prefix || specifier.startsWith(`${prefix}/`);
    if (matches && !allowed.some((fragment) => filename.includes(fragment))) {
      return `"${specifier}" is confined to adapter code (${allowed.join(", ")}).`;
    }
  }
  if (from === undefined) {
    return undefined;
  }
  const layer = layers[from];

  if (specifier.startsWith(".")) {
    const target = layerOfPath(resolve(dirname(filename), specifier) + "/");
    return target === from
      ? undefined
      : `Relative import leaves the "${from}" layer; import its package instead.`;
  }
  if (specifier.startsWith(WORKSPACE_SCOPE)) {
    const target = specifier.slice(WORKSPACE_SCOPE.length).split("/")[0] ?? "";
    if (target === from) {
      return `"${from}" must not import itself through its package name.`;
    }
    if (isLayerName(target) && layer.mayImport.includes(target)) {
      return undefined;
    }
    return `"${from}" may import only [${layer.mayImport.join(", ")}], not "${target}".`;
  }
  if (layer.pure && !(TEST_FILE.test(filename) && TEST_ONLY_MODULES.includes(specifier))) {
    return `"${from}" is a pure layer: no npm packages or Node built-ins ("${specifier}"). Add a port instead.`;
  }
  return undefined;
}

function report(context: Context, node: ESTree.Node, specifier: string): void {
  const problem = violationOf(context.filename, specifier);
  if (problem !== undefined) {
    context.report({ node, messageId: "violation", data: { problem } });
  }
}

const layerImports = defineRule({
  meta: {
    type: "problem",
    docs: { description: "Enforce the layer graph in tools/lint/layers.ts." },
    messages: { violation: "{{problem}}" },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        report(context, node, node.source.value);
      },
      ExportNamedDeclaration(node) {
        if (node.source !== null) {
          report(context, node, node.source.value);
        }
      },
      ExportAllDeclaration(node) {
        report(context, node, node.source.value);
      },
      ImportExpression(node) {
        if (node.source.type === "Literal" && typeof node.source.value === "string") {
          report(context, node, node.source.value);
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "architecture" },
  rules: { "layer-imports": layerImports },
});
