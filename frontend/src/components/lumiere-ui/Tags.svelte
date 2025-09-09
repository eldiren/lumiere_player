<script lang="ts">
  import { nanoid } from "nanoid";
  import { isDarkMode } from "../AppStore.svelte";

  let tag = $state("");
  let arrelementsmatch: { label: string }[] = $state([]);

  let regExpEscape = (s) => {
    return s.replace(/[-\\^$*+?.()|[\]{}]/g, "\\$&");
  };

  interface Props {
    tags?: string[];
    addKeys?: number[];
    maxTags?: number;
    onlyUnique?: boolean;
    removeKeys?: number[];
    placeholder?: string;
    allowPaste?: boolean;
    allowDrop?: boolean;
    splitWith?: string;
    autoComplete?: string[] | boolean;
    autoCompleteFilter?: boolean;
    autoCompleteKey?: string | boolean;
    autoCompleteMarkupKey?: string | boolean;
    autoCompleteStartFocused?: boolean;
    name?: string;
    id?: string;
    allowBlur?: boolean;
    disable?: boolean;
    minChars?: number;
    onlyAutocomplete?: boolean;
    labelText?: string;
    labelShow?: boolean;
    readonly?: boolean;
    onTagClick?: (tag: string) => void;
    autoCompleteShowKey?: string;
    onTagAdded?: (newTag: string, tags: string[]) => void;
    onTagRemoved?: (deletedTag: string, tags: string[]) => void;
    cleanOnBlur?: boolean;
    customValidation?: (tag: string) => boolean;
    onTags?: (tags: string[]) => void;
  }

  let {
    tags = $bindable([]),
    addKeys = [13],
    maxTags = 0,
    onlyUnique = false,
    removeKeys = [8],
    placeholder = "",
    allowPaste = false,
    allowDrop = false,
    splitWith = ",",
    autoComplete = false,
    autoCompleteFilter = false,
    autoCompleteKey = false,
    autoCompleteMarkupKey = false,
    autoCompleteStartFocused,
    name = "lumiere-tags-input",
    id = `lti_${nanoid(10)}`,
    allowBlur = false,
    disable = false,
    minChars = 1,
    onlyAutocomplete = false,
    labelText = name,
    labelShow = false,
    readonly = false,
    onTagClick = (tag: string) => {},
    autoCompleteShowKey = autoCompleteKey,
    onTagAdded = () => {},
    onTagRemoved = () => {},
    onTags = () => {},
    cleanOnBlur = false,
    customValidation
  }: Props = $props();

  let layoutElement: HTMLElement;
  let inputElement: HTMLInputElement;

  const autoCompleteIndexStart = $derived(autoCompleteStartFocused ? 0 : -1);
  let autoCompleteIndex = $state(autoCompleteIndexStart);
  const matchsID = $derived(id + "_matchs");
  const storePlaceholder = $derived(placeholder);

  const setTag = (e) => {
    const matches = document.getElementById(matchsID);
    // Get the focused tag from the autocomplete list, if there is one
    const focusedElement = matches?.querySelector("li.focus")?.textContent;

    // Set the current tag to the focused tag if there is one, otherwise use the input value
    const currentTag = focusedElement ?? e.target.value;

    if (addKeys) {
      addKeys.forEach((key) => {
        if (key === e.keyCode) {
          if (currentTag) e.preventDefault();

          if (autoComplete && onlyAutocomplete && document.getElementById(matchsID)) {
            addTag(arrelementsmatch?.[autoCompleteIndex]?.label);
          } else {
            addTag(currentTag);
          }
        }
      });
    }

    if (removeKeys) {
      removeKeys.forEach((key) => {
        if (key === e.keyCode && tag === "") {
          tags.pop();
          tags = tags;
          onTags(tags);

          arrelementsmatch = [];
          inputElement.readOnly = false;
          placeholder = storePlaceholder;
          inputElement.focus();
        }
      });
    }

    // ArrowDown : focus on first element of the autocomplete
    if (e.keyCode === 40 && autoComplete && document.getElementById(matchsID)) {
      autoCompleteIndex++;
      // Went off the list ? Go to the first
      if (autoCompleteIndex >= arrelementsmatch.length || autoCompleteIndex < 0) {
        autoCompleteIndex = 0;
      }
    } else if (e.keyCode === 38) {
      // ArrowUp
      autoCompleteIndex--;
      // Went off the list ? Go to the last
      if (autoCompleteIndex < 0 || autoCompleteIndex >= arrelementsmatch.length) {
        autoCompleteIndex = arrelementsmatch.length - 1;
      }
    } else if (e.keyCode === 27) {
      // Escape
      arrelementsmatch = [];
      inputElement.focus();
    }
  };

  const addTag = (currentTag: string) => {
    let currentObjTags;

    if (typeof currentTag === "object" && currentTag !== null) {
      if (!autoCompleteKey) {
        return console.error(
          "'autoCompleteKey' is necessary if 'autoComplete' result is an array of objects"
        );
      }

      if (onlyUnique) {
        let found = tags?.find((elem) => elem[autoCompleteKey] === currentTag[autoCompleteKey]);

        if (found) return;
      }

      currentObjTags = currentTag;
      currentTag = currentTag[autoCompleteKey].trim();
    } else {
      currentTag = currentTag.trim();
    }

    if (currentTag == "") return;
    if (maxTags && tags.length == maxTags) return;
    if (onlyUnique && tags.includes(currentTag)) return;
    if (onlyAutocomplete && arrelementsmatch.length === 0) return;

    if (customValidation && !customValidation(currentTag)) return;

    tags.push(currentObjTags ? currentObjTags : currentTag);
    tags = tags;
    tag = "";

    onTagAdded(currentTag, tags);
    onTags(tags);

    // Hide autocomplete list
    // Focus on tags input
    arrelementsmatch = [];
    autoCompleteIndex = autoCompleteIndexStart;
    inputElement.focus();

    if (maxTags && tags.length == maxTags) {
      inputElement.readOnly = true;
      placeholder = "";
    }
  };

  const removeTag = (i) => {
    tags.splice(i, 1);
    onTagRemoved(tags[i], tags);
    tags = tags;
    onTags(tags);
    // Hide autocomplete list
    // Focus on tags input
    arrelementsmatch = [];
    inputElement.readOnly = false;
    placeholder = storePlaceholder;
    inputElement.focus();
  };

  const onPaste = (e) => {
    if (!allowPaste) return;
    e.preventDefault();

    const data = getClipboardData(e);
    splitTags(data).map((tag) => addTag(tag));
  };

  const onDrop = (e) => {
    if (!allowDrop) return;
    e.preventDefault();

    const data = e.dataTransfer.getData("Text");
    splitTags(data).map((tag) => addTag(tag));
  };

  const onFocus = () => {
    layoutElement.classList.add("focus");
  };

  const onBlur = (e, currentTag: string) => {
    layoutElement.classList.remove("focus");

    if (allowBlur) {
      // A match is highlighted
      if (arrelementsmatch.length && autoCompleteIndex > -1) {
        addTag(arrelementsmatch?.[autoCompleteIndex]?.label);
      }
      // There is no match, but we may add a new tag
      else if (!arrelementsmatch.length) {
        e.preventDefault();
        addTag(currentTag);
      }
    }

    // Clean input on
    if (cleanOnBlur) {
      tag = "";
    }

    arrelementsmatch = [];
    autoCompleteIndex = autoCompleteIndexStart;
  };

  const onClick = () => {
    minChars == 0 && getMatchElements();
  };

  const getClipboardData = (e) => {
    if (window.clipboardData) {
      return window.clipboardData.getData("Text");
    }

    if (e.clipboardData) {
      return e.clipboardData.getData("text/plain");
    }

    return "";
  };

  const splitTags = (data: string) => {
    return data.split(splitWith).map((tag) => tag.trim());
  };

  const escapeHTML = (string: string) => {
    const htmlEscapes = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#x27;",
      "/": "&#x2F;"
    };
    return ("" + string).replace(/[&<>"'\/]/g, (match) => htmlEscapes[match]);
  };

  const buildMatchMarkup = (search, value) => {
    return escapeHTML(value).replace(
      RegExp(regExpEscape(search.toLowerCase()), "i"),
      "<strong>$&</strong>"
    );
  };

  const getMatchElements = async (input?: any) => {
    if (!autoComplete) return;
    if (maxTags && tags.length >= maxTags) return;

    let value = input ? input.target.value : "";
    let autoCompleteValues = [];

    if (Array.isArray(autoComplete)) {
      autoCompleteValues = autoComplete;
    }

    if (typeof autoComplete === "function") {
      if (autoComplete.constructor.name === "AsyncFunction") {
        autoCompleteValues = await autoComplete(value);
      } else {
        autoCompleteValues = autoComplete(value);
      }
    }

    if (autoCompleteValues.constructor.name === "Promise") {
      autoCompleteValues = await autoCompleteValues;
    }
    // Escape
    if (
      (minChars > 0 && value == "") ||
      (input && input.keyCode === 27) ||
      value.length < minChars
    ) {
      arrelementsmatch = [];
      return;
    }

    let matchs = autoCompleteValues;

    if (typeof autoCompleteValues[0] === "object" && autoCompleteValues !== null) {
      if (!autoCompleteKey) {
        return console.error(
          "'autoCompleteValue' is necessary if 'autoComplete' result is an array of objects"
        );
      }

      if (autoCompleteFilter !== false) {
        matchs = autoCompleteValues.filter((e) =>
          e[autoCompleteKey].toLowerCase().includes(value.toLowerCase())
        );
      }
      matchs = matchs.map((matchTag) => {
        return {
          label: matchTag,
          search: autoCompleteMarkupKey
            ? matchTag[autoCompleteMarkupKey]
            : buildMatchMarkup(value, matchTag[autoCompleteKey])
        };
      });
    } else {
      if (autoCompleteFilter !== false) {
        matchs = autoCompleteValues.filter((e) => e.toLowerCase().includes(value.toLowerCase()));
      }
      matchs = matchs.map((matchTag) => {
        return {
          label: matchTag,
          search: buildMatchMarkup(value, matchTag)
        };
      });
    }

    if (onlyUnique === true && !autoCompleteKey) {
      matchs = matchs.filter((tag) => !tags.includes(tag.label));
    }

    arrelementsmatch = matchs;
  };
</script>

<div
  class="lumiere-tags-input-layout"
  class:lti-layout-disable={disable}
  class:lti-layout-readonly={readonly}
  bind:this={layoutElement}
>
  <label for={id} class={labelShow ? "" : "sr-only"}>{labelText}</label>

  {#if tags.length > 0}
    {#each tags as tag, i}
      <button
        type="button"
        class="lumiere-tags-input-tag bg-zinc-700 text-zinc-800 dark:text-zinc-200"
        onclick={() => onTagClick(tag)}
      >
        {#if typeof tag === "string"}
          {tag}
        {:else}
          {tag[autoCompleteShowKey]}
        {/if}
        {#if !disable && !readonly}
          <span class="lumiere-tags-input-tag-remove" onpointerdown={() => removeTag(i)}>
            &#215;</span
          >
        {/if}
      </button>
    {/each}
  {/if}
  <input
    style="--textcolor: {isDarkMode ? '#e4e4e7' : '#27272a'}"
    type="text"
    {id}
    {name}
    bind:this={inputElement}
    bind:value={tag}
    onkeydown={setTag}
    onkeyup={getMatchElements}
    onpaste={onPaste}
    ondrop={onDrop}
    onfocus={onFocus}
    onblur={(e) => onBlur(e, tag)}
    onpointerdown={onClick}
    class="lumiere-tags-input"
    {placeholder}
    disabled={disable || readonly}
    autocomplete="off"
  />
</div>

{#if autoComplete && arrelementsmatch.length > 0}
  <div class="lumiere-tags-input-matchs-parent">
    <ul id="{id}_matchs" class="lumiere-tags-input-matchs">
      {#each arrelementsmatch as element, index}
        <li
          tabindex="-1"
          class:focus={index === autoCompleteIndex}
          onpointerdown={(e) => {
            e.preventDefault();
            addTag(element.label);
          }}
        >
          {@html element.search}
        </li>
      {/each}
    </ul>
  </div>
{/if}

<style>
  /* CSS lumiere-tags-input */

  .lumiere-tags-input,
  .lumiere-tags-input-tag,
  .lumiere-tags-input-matchs,
  .lumiere-tags-input-layout label {
    font-family:
      -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, "Fira Sans",
      "Droid Sans", "Helvetica Neue", sans-serif;
    font-size: 14px;
    padding: 2px 5px;
  }

  .lumiere-tags-input-layout label {
    margin: 4px 5px 0 0;
    padding: 0;
    font-weight: 500;
  }

  /* lumiere-tags-input-layout */

  .lumiere-tags-input-layout {
    display: -webkit-box;
    display: -ms-flexbox;
    display: flex;
    -ms-flex-wrap: wrap;
    flex-wrap: wrap;
    -webkit-box-align: center;
    -ms-flex-align: center;
    align-items: center;
    padding: 0px 5px 5px 5px;
  }

  .lumiere-tags-input-layout:focus-within {
    outline: 5px auto -webkit-focus-ring-color;
  }

  /* lumiere-tags-input */

  .lumiere-tags-input {
    /* Parent handles background */
    background: unset;
    -webkit-box-flex: 1;
    -ms-flex: 1;
    flex: 1;
    margin: 0;
    margin-top: 5px;
    border: none;
    color: var(--textcolor);
  }

  .lumiere-tags-input:focus {
    outline: 0;
  }

  /* lumiere-tags-input-tag */

  .lumiere-tags-input-tag {
    cursor: text;
    display: -webkit-box;
    display: -ms-flexbox;
    display: flex;
    white-space: nowrap;
    user-select: text;
    list-style: none;
    border: none;
    border-radius: 2px;
    margin-right: 5px;
    margin-top: 5px;
    font-weight: 400;
  }

  /*.lumiere-tags-input-tag:hover {
    background: #CCC;
}*/

  .lumiere-tags-input-tag-remove {
    cursor: pointer;
    margin-left: 5px;
  }

  /* lumiere-tags-input-matchs */

  .lumiere-tags-input-matchs-parent {
    position: relative;
  }

  .lumiere-tags-input-matchs {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    margin: 3px 0;
    padding: 0px;
    background: #fff;
    border: solid 1px #ccc;
    border-radius: 2px;
    max-height: 310px;
    overflow: scroll;
    overflow-x: auto;
  }

  .lumiere-tags-input-matchs li {
    list-style: none;
    padding: 5px;
    border-radius: 2px;
    cursor: pointer;
  }

  .lumiere-tags-input-matchs li:hover,
  .lumiere-tags-input-matchs li.focus {
    background: #000;
    color: #fff;
    outline: none;
  }

  /* lumiere-tags-input disabled */

  .lumiere-tags-input:disabled {
    background: transparent;
  }

  .lumiere-tags-input-layout.lti-layout-disable,
  .lumiere-tags-input-layout.lti-layout-disable input {
    cursor: not-allowed;
    background: #eaeaea;
  }

  .lumiere-tags-input-layout.lti-layout-disable:hover,
  .lumiere-tags-input-layout.lti-layout-disable:focus,
  .lumiere-tags-input-layout.lti-layout-readonly:hover,
  .lumiere-tags-input-layout.lti-layout-readonly:focus {
    border-color: #ccc;
  }

  .lumiere-tags-input-layout.lti-layout-disable .lumiere-tags-input-tag {
    background: #aeaeae;
  }

  .lumiere-tags-input-layout.lti-layout-disable .lumiere-tags-input-tag-remove {
    cursor: not-allowed;
  }

  .lumiere-tags-input-layout label.sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }
</style>
