<script lang="ts">
  import { untrack } from "svelte";
  import { Button, Label } from "bits-ui";
  import * as Dialog from "$lib/components/ui/dialog/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import AppSelect from "$lib/components/AppSelect.svelte";
  import { MediaType, type SmartQueryRule } from "$lib/interfaces/media";

  interface Props {
    open: boolean;
    title?: string;
    initialRules?: SmartQueryRule[];
    onSave: (rules: SmartQueryRule[]) => void;
  }

  let {
    open = $bindable(false),
    title = "Smart Playlist",
    initialRules = [],
    onSave
  }: Props = $props();

  // Fields a rule can match on. `value` is the field name sent to the API
  const matchFields = [
    { label: "Album", value: "album" },
    { label: "Album Artist", value: "albumArtist" },
    { label: "Artist", value: "artist" },
    { label: "Bit Rate", value: "bitRate" },
    { label: "BPM", value: "bpm" },
    { label: "Description", value: "description" },
    { label: "Compilation", value: "compilation" },
    { label: "Composer", value: "composer" },
    { label: "Date Added", value: "dateAdded" },
    { label: "Date Modified", value: "dateModified" },
    { label: "Disc Number", value: "discNumber" },
    { label: "Genre", value: "genre" },
    { label: "Kind", value: "kind" },
    { label: "Last Played", value: "playDate" },
    { label: "Location", value: "location" },
    { label: "Media Type", value: "mediaType" },
    { label: "Name", value: "name" },
    { label: "Playlist", value: "playlist" },
    { label: "Plays", value: "playCount" },
    { label: "Rating", value: "rating" },
    { label: "Sample Rate", value: "sampleRate" },
    { label: "Season", value: "season" },
    { label: "Show", value: "show" },
    { label: "Size", value: "size" },
    { label: "Total Time", value: "totalTime" },
    { label: "Track Number", value: "mediaNumber" },
    { label: "Year", value: "year" }
  ];

  // "contain" operators — value is the op stored on the rule's criteria.
  const operators = [
    { label: "contains", value: "regex" },
    { label: "is", value: "eq" },
    { label: "is not", value: "ne" },
    { label: "is greater than", value: "gt" },
    { label: "is less than", value: "lt" },
    { label: "is in the range", value: "range" }
  ];

  // The Media Type field matches the numeric MediaType enum, so its value is a select of our
  // established media types (not free text) and only "is" / "is not" apply.
  const MEDIA_TYPE_FIELD = "mediaType";
  const mediaTypeOptions = [
    { label: "Audio Track", value: String(MediaType.AudioTrack) },
    { label: "Video Track", value: String(MediaType.VideoTrack) },
    { label: "Playlist", value: String(MediaType.Playlist) },
    { label: "Album", value: String(MediaType.Album) },
    { label: "Collection", value: String(MediaType.Collection) },
    { label: "YouTube", value: String(MediaType.YouTube) }
  ];
  const mediaTypeOperators = [
    { label: "is", value: "eq" },
    { label: "is not", value: "ne" }
  ];

  const limitUnits = [
    { label: "items", value: "items" },
    { label: "minutes", value: "minutes" },
    { label: "hours", value: "hours" },
    { label: "MB", value: "MB" },
    { label: "GB", value: "GB" }
  ];

  // "selected by" — encoded as "field:direction", or "random". Decoded into a sort rule.
  const selectedByOptions = [
    { label: "random", value: "random" },
    { label: "album", value: "album:1" },
    { label: "artist", value: "artist:1" },
    { label: "name", value: "name:1" },
    { label: "genre", value: "genre:1" },
    { label: "highest rating", value: "rating:-1" },
    { label: "lowest rating", value: "rating:1" },
    { label: "most recently added", value: "dateAdded:-1" },
    { label: "least recently added", value: "dateAdded:1" },
    { label: "most recently played", value: "playDate:-1" },
    { label: "least recently played", value: "playDate:1" },
    { label: "most often played", value: "playCount:-1" },
    { label: "least often played", value: "playCount:1" }
  ];

  type MatchRow = { field: string; op: string; value: string; value2: string };

  const emptyRow = (): MatchRow => ({ field: "artist", op: "regex", value: "", value2: "" });

  const sortRuleToSelectedBy = (rule: SmartQueryRule): string =>
    rule.criteria.op === "random" ? "random" : `${rule.field}:${rule.criteria.value}`;

  const selectedByToSortRule = (value: string): SmartQueryRule => {
    if (value === "random")
      return { operation: "sort", field: "", criteria: { op: "random", value: 1 } };

    const [field, dir] = value.split(":");
    return { operation: "sort", field, criteria: { op: "none", value: Number(dir) } };
  };

  type FormState = {
    matchEnabled: boolean;
    matchRows: MatchRow[];
    limitEnabled: boolean;
    limitValue: string;
    limitUnit: string;
    selectedBy: string;
  };

  // Decode an existing rule set into the form's field state.
  const computeState = (rules: SmartQueryRule[]): FormState => {
    const rows = (rules ?? [])
      .filter((r) => r.operation === "match")
      .map((r) => ({
        field: r.field,
        op: r.criteria.op,
        value:
          r.field === MEDIA_TYPE_FIELD
            ? String(r.criteria.value ?? "")
            : Array.isArray(r.criteria.value)
              ? (r.criteria.value[0] ?? "")
              : (r.criteria.value ?? ""),
        value2: Array.isArray(r.criteria.value) ? (r.criteria.value[1] ?? "") : ""
      }));

    const limitRule = (rules ?? []).find((r) => r.operation === "limit");
    const sortRule = (rules ?? []).find((r) => r.operation === "sort");

    return {
      // Enable the match section when there are match rules, or when starting fresh (no
      // rules at all) so the visible default row is actually captured on save.
      matchEnabled: rows.length > 0 || (rules ?? []).length === 0,
      matchRows: rows.length > 0 ? rows : [emptyRow()],
      limitEnabled: !!limitRule,
      limitValue: limitRule ? String(limitRule.criteria.value ?? "25") : "25",
      limitUnit: limitRule ? limitRule.criteria.op || "items" : "items",
      selectedBy: sortRule ? sortRuleToSelectedBy(sortRule) : "random"
    };
  };

  // State initializers run on mount. The parents remount the dialog (via {#if open}) each
  // time it opens, so these always reflect the current `initialRules`. The $effect below is
  // a belt-and-suspenders re-init for any caller that keeps the dialog mounted.
  const initial = untrack(() => computeState(initialRules));
  let matchEnabled = $state(initial.matchEnabled);
  let matchRows: MatchRow[] = $state(initial.matchRows);
  let limitEnabled = $state(initial.limitEnabled);
  let limitValue = $state(initial.limitValue);
  let limitUnit = $state(initial.limitUnit);
  let selectedBy = $state(initial.selectedBy);

  const initFromRules = (rules: SmartQueryRule[]) => {
    const s = computeState(rules);
    matchEnabled = s.matchEnabled;
    matchRows = s.matchRows;
    limitEnabled = s.limitEnabled;
    limitValue = s.limitValue;
    limitUnit = s.limitUnit;
    selectedBy = s.selectedBy;
  };

  let wasOpen = $state(open);
  $effect(() => {
    if (open && !wasOpen) initFromRules(initialRules);
    wasOpen = open;
  });

  // Media-type rows only support is / is not with a MediaType value. When a row is switched
  // to Media Type, snap a stale operator (e.g. the default "contains") to "is" and clear any
  // leftover free-text value so an unconfigured row doesn't save a NaN match.
  $effect(() => {
    const validTypeValues = new Set(mediaTypeOptions.map((o) => o.value));
    let changed = false;
    const next = matchRows.map((r) => {
      if (r.field !== MEDIA_TYPE_FIELD) return r;
      let nr = r;
      if (nr.op !== "eq" && nr.op !== "ne") {
        nr = { ...nr, op: "eq" };
        changed = true;
      }
      if (nr.value !== "" && !validTypeValues.has(nr.value)) {
        nr = { ...nr, value: "" };
        changed = true;
      }
      return nr;
    });
    if (changed) matchRows = next;
  });

  const addRow = () => (matchRows = [...matchRows, emptyRow()]);
  const removeRow = (idx: number) => {
    matchRows = matchRows.filter((_, i) => i !== idx);
    if (matchRows.length === 0) matchRows = [emptyRow()];
  };

  const buildRules = (): SmartQueryRule[] => {
    const rules: SmartQueryRule[] = [];

    if (matchEnabled) {
      for (const row of matchRows) {
        if (!row.field || !row.op || row.value === "") continue;
        let value: any;
        if (row.field === MEDIA_TYPE_FIELD) value = Number(row.value);
        else if (row.op === "range") value = [row.value, row.value2];
        else value = row.value;
        rules.push({ operation: "match", field: row.field, criteria: { op: row.op, value } });
      }
    }

    if (limitEnabled) {
      rules.push({
        operation: "limit",
        field: "",
        criteria: { op: limitUnit, value: Number(limitValue) || 0 }
      });
      rules.push(selectedByToSortRule(selectedBy));
    }

    return rules;
  };

  const handleSave = () => {
    onSave(buildRules());
    open = false;
  };
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-w-2xl border-0 bg-zinc-300 shadow-lg dark:bg-zinc-800">
    <Dialog.Header>
      <Dialog.Title class="text-zinc-800 dark:text-zinc-200">{title}</Dialog.Title>
    </Dialog.Header>

    <div class="flex flex-col gap-4">
      <!-- Match rules -->
      <div class="flex items-center space-x-3">
        <Checkbox id="smart-match" bind:checked={matchEnabled} />
        <Label.Root class="text-zinc-800 dark:text-zinc-200" for="smart-match"
          >Match the following rule:</Label.Root>
      </div>

      <div class="flex flex-col gap-2" class:opacity-40={!matchEnabled}>
        {#each matchRows as row, idx (idx)}
          {@const isMediaType = row.field === MEDIA_TYPE_FIELD}
          <div class="flex flex-row flex-wrap items-center gap-2">
            <AppSelect
              class="min-w-[9rem]"
              label="Field"
              items={matchFields}
              bind:value={row.field} />
            <AppSelect
              class="min-w-[9rem]"
              label="Operator"
              items={isMediaType ? mediaTypeOperators : operators}
              bind:value={row.op} />
            {#if isMediaType}
              <div class="min-w-0 flex-1" class:pointer-events-none={!matchEnabled}>
                <AppSelect
                  class="w-full"
                  label="Media Type"
                  items={mediaTypeOptions}
                  bind:value={row.value} />
              </div>
            {:else}
              <input
                class="h-9 min-w-0 flex-1 border-b border-gray-400 bg-transparent px-1.5 text-black focus:outline-none dark:text-gray-200"
                disabled={!matchEnabled}
                bind:value={row.value} />
              {#if row.op === "range"}
                <span class="text-zinc-800 dark:text-zinc-200">to</span>
                <input
                  class="h-9 min-w-0 flex-1 border-b border-gray-400 bg-transparent px-1.5 text-black focus:outline-none dark:text-gray-200"
                  disabled={!matchEnabled}
                  bind:value={row.value2} />
              {/if}
            {/if}
            <Button.Root
              class="flex h-8 w-8 items-center justify-center rounded-full hover:bg-zinc-400 disabled:opacity-40"
              disabled={!matchEnabled}
              onclick={() => removeRow(idx)}>
              <i class="material-icons text-zinc-800 dark:text-zinc-200">remove_circle_outline</i>
            </Button.Root>
            <Button.Root
              class="flex h-8 w-8 items-center justify-center rounded-full hover:bg-zinc-400 disabled:opacity-40"
              disabled={!matchEnabled}
              onclick={addRow}>
              <i class="material-icons text-zinc-800 dark:text-zinc-200">add_circle_outline</i>
            </Button.Root>
          </div>
        {/each}
      </div>

      <!-- Limit -->
      <div class="flex flex-row flex-wrap items-center gap-2">
        <div class="flex items-center space-x-3">
          <Checkbox id="smart-limit" bind:checked={limitEnabled} />
          <Label.Root class="text-zinc-800 dark:text-zinc-200" for="smart-limit"
            >Limit to</Label.Root>
        </div>
        <input
          class="h-9 w-16 border-b border-gray-400 bg-transparent px-1.5 text-black focus:outline-none disabled:opacity-40 dark:text-gray-200"
          type="number"
          min="0"
          disabled={!limitEnabled}
          bind:value={limitValue} />
        <div class:opacity-40={!limitEnabled}>
          <AppSelect class="min-w-[7rem]" label="Unit" items={limitUnits} bind:value={limitUnit} />
        </div>
        <span class="text-zinc-800 dark:text-zinc-200">selected by</span>
        <div class:opacity-40={!limitEnabled}>
          <AppSelect
            class="min-w-[11rem]"
            label="Selected by"
            items={selectedByOptions}
            bind:value={selectedBy} />
        </div>
      </div>
    </div>

    <Dialog.Footer>
      <Button.Root
        class="rounded-sm bg-zinc-500/60 px-4 py-1 text-black hover:bg-zinc-500/40"
        onclick={() => (open = false)}>Cancel</Button.Root>
      <Button.Root
        class="rounded-sm bg-zinc-500 px-4 py-1 text-black hover:bg-zinc-500/85"
        onclick={handleSave}>OK</Button.Root>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
