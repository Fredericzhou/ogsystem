/**
 * @fileoverview Search/ranking and semantic hint extraction for NL2OGS prompts.
 * File Set: nl2ogs-context
 * Responsibilities:
 * - Build reusable search index over role/model catalogs.
 * - Rank query matches and extract fixed intent hints from user text.
 * Boundaries:
 * - Heuristic assistance only; no DSL validation.
 */
import type {
  Nl2OgsCatalogSearchResult,
  Nl2OgsContext,
  Nl2OgsModelSummary,
  Nl2OgsRoleSummary,
  Nl2OgsSemanticHint
} from "./types.js";

type SearchField<T> = {
  getter: (item: T) => string | string[] | undefined;
  weight: number;
};

type WeightedHaystack = {
  text: string;
  weight: number;
};

type IndexedCatalogItem<T> = {
  item: T;
  haystacks: WeightedHaystack[];
};

type SearchIndex = {
  roles: IndexedCatalogItem<Nl2OgsRoleSummary>[];
  models: IndexedCatalogItem<Nl2OgsModelSummary>[];
};

const ROLE_SEARCH_FIELDS: SearchField<Nl2OgsRoleSummary>[] = [
  { getter: (item) => item.roleId, weight: 5 },
  { getter: (item) => item.name, weight: 4 },
  { getter: (item) => item.tags, weight: 3 },
  { getter: (item) => item.outputEvents, weight: 2 },
  { getter: (item) => item.description, weight: 1 }
];

const MODEL_SEARCH_FIELDS: SearchField<Nl2OgsModelSummary>[] = [
  { getter: (item) => item.modelRef, weight: 5 },
  { getter: (item) => item.provider, weight: 3 },
  { getter: (item) => item.name, weight: 3 },
  { getter: (item) => item.model, weight: 4 },
  { getter: (item) => item.tags, weight: 2 },
  { getter: (item) => item.variants, weight: 2 },
  { getter: (item) => item.status, weight: 1 },
  { getter: (item) => item.reasoningEffort, weight: 1 }
];

const searchIndexCache = new WeakMap<Nl2OgsContext, SearchIndex>();

function normalize(text: string): string {
  return text.toLowerCase();
}

function tokenize(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .split(/[^a-z0-9\u4e00-\u9fff._:-]+/i)
        .map((item) => item.trim())
        .filter(Boolean)
    )
  );
}

function buildIndex<T>(args: {
  items: T[];
  fields: SearchField<T>[];
}): IndexedCatalogItem<T>[] {
  return args.items.map((item) => {
    const haystacks = args.fields.flatMap((field) => {
      const value = field.getter(item);
      if (Array.isArray(value)) {
        return value.map((entry) => ({
          text: normalize(entry),
          weight: field.weight
        }));
      }
      return value
        ? [
            {
              text: normalize(value),
              weight: field.weight
            }
          ]
        : [];
    });
    return {
      item,
      haystacks
    };
  });
}

function getSearchIndex(context: Nl2OgsContext): SearchIndex {
  const cached = searchIndexCache.get(context);
  if (cached) {
    return cached;
  }

  const next: SearchIndex = {
    roles: buildIndex({
      items: context.roleCatalog,
      fields: ROLE_SEARCH_FIELDS
    }),
    models: buildIndex({
      items: context.modelCatalog,
      fields: MODEL_SEARCH_FIELDS
    })
  };
  searchIndexCache.set(context, next);
  return next;
}

function rankMatches<T>(args: {
  query: string;
  index: IndexedCatalogItem<T>[];
}): Array<Nl2OgsCatalogSearchResult<T>> {
  const query = normalize(args.query).trim();
  const tokens = tokenize(query);
  if (!query) {
    return [];
  }

  const ranked: Array<Nl2OgsCatalogSearchResult<T>> = [];
  for (const entry of args.index) {
    let score = 0;
    const reasons: string[] = [];
    for (const haystack of entry.haystacks) {
      const factor = haystack.weight;
      if (haystack.text === query) {
        score += 20 * factor;
        reasons.push(`exact:${query}`);
      } else if (haystack.text.includes(query)) {
        score += 10 * factor;
        reasons.push(`contains:${query}`);
      }
      for (const token of tokens) {
        if (haystack.text === token) {
          score += 6 * factor;
          reasons.push(`exact:${token}`);
        } else if (haystack.text.includes(token)) {
          score += 2 * factor;
          reasons.push(`contains:${token}`);
        }
      }
    }

    if (score > 0) {
      ranked.push({
        item: entry.item,
        score,
        reason: Array.from(new Set(reasons)).slice(0, 3).join(", ")
      });
    }
  }

  ranked.sort((left, right) => right.score - left.score);
  return ranked;
}

export function searchRoles(
  context: Nl2OgsContext,
  query: string,
  limit = 8
): Array<Nl2OgsCatalogSearchResult<Nl2OgsRoleSummary>> {
  const index = getSearchIndex(context);
  return rankMatches({
    query,
    index: index.roles
  }).slice(0, limit);
}

export function searchModels(
  context: Nl2OgsContext,
  query: string,
  limit = 8
): Array<Nl2OgsCatalogSearchResult<Nl2OgsModelSummary>> {
  const index = getSearchIndex(context);
  return rankMatches({
    query,
    index: index.models
  }).slice(0, limit);
}

type HintRule = {
  pattern: RegExp;
  hint: Nl2OgsSemanticHint;
};

const HINT_RULES: HintRule[] = [
  {
    pattern: /并行|同时|多路|多个专家|多学科|fan[ -]?out|parallel/i,
    hint: {
      kind: "routing_mode",
      label: "parallel_split",
      detail: 'Detected intent to start all statically declared normal downstream branches. Consider `role.mode.<roleId>=parallel_split`; physical overlap is bounded by the runtime concurrency limit and commits remain ordered.'
    }
  },
  {
    pattern: /汇总|汇聚|聚合|合并|统一评审|总审|收敛|join|all[_ -]?of/i,
    hint: {
      kind: "join_mode",
      label: "all_of",
      detail: 'Detected merge intent. Consider `join.mode.<roleId>=all_of` plus `join.sources.<roleId>=...`.'
    }
  },
  {
    pattern: /会诊|共识|投票|多数|至少|最少|法定人数|quorum|majority|threshold|vote|consensus/i,
    hint: {
      kind: "join_mode",
      label: "quorum_of",
      detail: 'Detected quorum intent. Use `join.mode.<roleId>=quorum_of`, `join.sources.<roleId>=...`, and `join.min.<roleId>=N`.'
    }
  },
  {
    pattern: /循环|重试|反复|再次|回到|rebuttal|retry|loop/i,
    hint: {
      kind: "loop_hint",
      label: "loop.max",
      detail: "Detected loop intent. Add `loop.max.<roleId>=N` and make the loop-back edge explicit."
    }
  },
  {
    pattern: /入口|开始|受理|接收|intake|entry/i,
    hint: {
      kind: "entry_hint",
      label: "Start role connection",
      detail: "Detected entry intent. Connect each candidate role from start[开始] with the structural START event."
    }
  },
  {
    pattern: /输出|结束|总结|报告|final|summary|report/i,
    hint: {
      kind: "terminal_hint",
      label: "End role connection",
      detail: "Detected terminal intent. Connect each counted terminal role directly to end[结束]."
    }
  },
  {
    pattern: /人工审核|人工评审|人工审批|审核|评审|审批|批准|签核|返工|human[ -]?in[ -]?loop|human review|approval|approve|rework|sign[ -]?off/i,
    hint: {
      kind: "review_policy",
      label: "review.*",
      detail: "Detected human review intent. Prefer runtime-native `review.*` metadata on the reviewed role, not a synthetic reviewer role."
    }
  },
  {
    pattern: /错误补偿|失败补偿|异常处理|失败处理|错误处理|故障恢复|补偿|fallback|compensation|failure|error handler|ERROR(?:\.[A-Z0-9_]+)?/i,
    hint: {
      kind: "error_policy",
      label: "ERROR*",
      detail: "Detected runtime failure routing intent. Add role-origin `ERROR` or `ERROR.<errorCode>` edges to a handler role; role outputs must not emit ERROR*."
    }
  },
  {
    pattern: /上下文|反馈|评审意见|审核意见|返工意见|输入映射|投影|context\.map|human_review|source\(|previous output/i,
    hint: {
      kind: "context_projection",
      label: "context.map",
      detail: "Detected context projection intent. Use `context.map.<roleId>.<field>=...` with direct/global/source selectors and optional `?` for review feedback."
    }
  },
  {
    pattern: /模型|推理|快一点|低成本|高质量|fast|cheap|deep|reasoning/i,
    hint: {
      kind: "model_lookup",
      label: "model selection",
      detail: 'Detected technical binding intent. Configure a Harness Template in Studio or `.ogs/execution-bindings.json`; keep it out of Mermaid.'
    }
  },
  {
    pattern: /兼容|旧版|老流程|profile|exec\.bind/i,
    hint: {
      kind: "binding_policy",
      label: "exec.bind",
      detail: "Detected retired exec-binding intent. Configure a v2 Harness Template instead; `exec.bind` is rejected."
    }
  }
];

export function detectSemanticHints(message: string): Nl2OgsSemanticHint[] {
  const hints: Nl2OgsSemanticHint[] = [];
  for (const rule of HINT_RULES) {
    if (rule.pattern.test(message)) {
      hints.push(rule.hint);
    }
  }
  return Array.from(
    new Map(hints.map((item) => [`${item.kind}:${item.label}`, item])).values()
  );
}
