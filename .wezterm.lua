local wezterm = require("wezterm")
local config = wezterm.config_builder()

config.scrollback_lines = 35000

-- Use wezterm's own terminfo so neovim sets scroll regions correctly
-- (works around a wezterm bug exposed by xterm-256color's smglr capability).
-- See https://github.com/neovim/neovim/issues/35133
config.term = 'wezterm'

-- match cmd+<letter> bindings by physical key, so they work under the Russian layout as well
config.key_map_preference = "Physical"

config.font = wezterm.font("MonacoLigaturized Nerd Font Mono")
config.font_size = 14.0

config.initial_cols = 194
config.initial_rows = 50

config.window_decorations = "RESIZE"

-- config.color_scheme = "Catppuccin Frappe"
config.color_schemes = {
  ["Catppuccin_Frappe_Custom"] = {
    ansi = {
      "#000000", -- Black (Ansi 0)
      "#ee5849", -- Red (Ansi 1)
      "#75a774", -- Green (Ansi 2)
      "#d1b93b", -- Yellow (Ansi 3)
      "#47a7d1", -- Blue (Ansi 4)
      "#cc87ce", -- Magenta (Ansi 5)
      "#99ccd4", -- Cyan (Ansi 6)
      "#cadbda", -- White (Ansi 7)
    },
    brights = {
      "#000000", -- Bright Black (Ansi 8)
      "#ee5849", -- Bright Red (Ansi 9)
      "#75a774", -- Bright Green (Ansi 10)
      "#d1b93b", -- Bright Yellow (Ansi 11)
      "#47a7d1", -- Bright Blue (Ansi 12)
      "#cc87ce", -- Bright Magenta (Ansi 13)
      "#99ccd4", -- Bright Cyan (Ansi 14)
      "#cadbda", -- Bright White (Ansi 15)
    },
    background = "#38414f", -- Background Color
    foreground = "#beccc8", -- Foreground Color
    cursor_bg = "#ffffff", -- Cursor Color
    cursor_fg = "#000000", -- Cursor Text Color
    selection_bg = "#9bc9fa", -- Selection Color
    selection_fg = "#000000", -- Selected Text Color
  },
}
config.color_scheme = "Catppuccin_Frappe_Custom"

-- change colorscheme for ssh
local function is_ssh_session(pane)
  local domain_name = pane:get_domain_name()
  if domain_name and domain_name:match("^SSH:") then
    return true
  end

  local process_name = pane:get_foreground_process_name()
  if process_name and process_name:match("ssh") then
    return true
  end

  return false
end
wezterm.on("update-status", function(window, pane)
  local overrides = window:get_config_overrides() or {}

  if is_ssh_session(pane) then
    if not overrides.colors then
      overrides.colors = {}
    end

    local ssh_color = "#803932"

    overrides.colors.background = ssh_color
    overrides.colors.foreground = "#ffffff"
  else
    -- Reset to default colors when not in SSH
    overrides.colors = nil
  end

  window:set_config_overrides(overrides)
end)

-- compatibility with neovim
local function is_neovim_process(pane)
  local process_name = pane:get_foreground_process_name()
  return process_name:match("n?vim") ~= nil
end

-- pi runs as node (told apart from other node processes by the `π - ` title the titlebar-spinner
-- extension writes); the pi-bolt wrapper spawns the `pi` TUI binary (`pi-bin` before the
-- 2026-12-24 build). Pi-Bolt writes its own title after the extension, so the title is not
-- checked for it.
local function is_pi_process(pane)
  local process_name = pane:get_foreground_process_name()
  if process_name == nil then
    return false
  end

  if process_name:match("/pi%-bin$") or process_name:match("/pi$") then
    return true
  end

  if not process_name:match("/node$") then
    return false
  end

  return pane:get_title():find("π - ", 1, true) ~= nil
end

local function create_neovim_keybind(key)
  return {
    key = key,
    mods = "CMD",
    action = wezterm.action_callback(function(window, pane)
      if is_neovim_process(pane) then
        local mods = "ALT"
        local key_to_send = key

        if key_to_send:match("[A-Z]") then
          mods = "ALT|SHIFT"
          key_to_send = key_to_send:lower()
        end

        window:perform_action({ SendKey = { key = key_to_send, mods = mods } }, pane)
      else
        window:perform_action({ SendKey = { key = key, mods = "CMD" } }, pane)
      end
    end),
  }
end

-- hotkeys
config.keys = {
  create_neovim_keybind("a"),
  create_neovim_keybind("A"),
  create_neovim_keybind("F"),
  create_neovim_keybind("r"),
  create_neovim_keybind("R"),
  create_neovim_keybind("s"),
  create_neovim_keybind("x"),
  create_neovim_keybind("\\"),

  -- cmd + f - search functionality with cleared search term
  {
    key = "f",
    mods = "CMD",
    action = wezterm.action_callback(function(window, pane)
      if is_neovim_process(pane) then
        window:perform_action({ SendKey = { key = "f", mods = "ALT" } }, pane)
      else
        window:perform_action(wezterm.action.Search({ CaseInSensitiveString = "" }), pane)
      end
    end),
  },

  -- cmd + c - copy to clipboard functionality
  {
    key = "c",
    mods = "CMD",
    action = wezterm.action_callback(function(window, pane)
      if is_neovim_process(pane) then
        window:perform_action({ SendKey = { key = "c", mods = "ALT" } }, pane)
      -- pi owns the mouse selection, so the terminal one is empty and CopyTo would
      -- overwrite the clipboard with nothing; `app.message.copy` copies it instead
      elseif is_pi_process(pane) then
        window:perform_action({ SendKey = { key = "c", mods = "ALT" } }, pane)
      else
        window:perform_action(wezterm.action.CopyTo("Clipboard"), pane)
      end
    end),
  },

  -- cmd + v - paste from clipboard functionality
  {
    key = "v",
    mods = "CMD",
    action = wezterm.action_callback(function(window, pane)
      -- pi reads the clipboard itself, so a picture in it is pasted as well
      if is_pi_process(pane) then
        window:perform_action({ SendKey = { key = "v", mods = "CTRL" } }, pane)
      else
        window:perform_action(wezterm.action.PasteFrom("Clipboard"), pane)
      end
    end),
  },

  -- cmd + w - close window
  {
    key = "w",
    mods = "CMD",
    action = wezterm.action_callback(function(window, pane)
      if is_neovim_process(pane) then
        window:perform_action({ SendKey = { key = "w", mods = "ALT" } }, pane)
      else
        window:perform_action(wezterm.action.CloseCurrentTab({ confirm = false }), pane)
      end
    end),
  },

  -- cmd + t - open new tab
  {
    key = "t",
    mods = "CMD",
    action = wezterm.action_callback(function(window, pane)
      window:perform_action(wezterm.action.SpawnTab("CurrentPaneDomain"), pane)
    end),
  },
  -- cmd + n - open new window
  {
    key = "n",
    mods = "CMD",
    action = wezterm.action.SpawnWindow,
  },

  -- option + left - move cursor one word left
  {
    key = "LeftArrow",
    mods = "OPT",
    action = wezterm.action.SendKey({ key = "b", mods = "ALT" }),
  },
  -- option + right - move cursor one word right
  {
    key = "RightArrow",
    mods = "OPT",
    action = wezterm.action.SendKey({ key = "f", mods = "ALT" }),
  },

  -- cmd + left - move cursor to the start of line
  {
    key = "LeftArrow",
    mods = "CMD",
    action = wezterm.action.SendKey({ key = "a", mods = "CTRL" }),
  },
  -- cmd + right - move cursor to the end of line
  {
    key = "RightArrow",
    mods = "CMD",
    action = wezterm.action.SendKey({ key = "e", mods = "CTRL" }),
  },
  -- cmd + down - jump to the next user prompt (pi) as super+down
  {
    key = "DownArrow",
    mods = "CMD",
    action = wezterm.action.SendString("\x1b[1;9B"),
  },
  -- cmd + shift + down - jump to the latest message (pi) as super+shift+down
  {
    key = "DownArrow",
    mods = "CMD|SHIFT",
    action = wezterm.action.SendString("\x1b[1;10B"),
  },
  -- cmd + up - jump to the previous user prompt (pi) as super+up
  {
    key = "UpArrow",
    mods = "CMD",
    action = wezterm.action.SendString("\x1b[1;9A"),
  },
  -- cmd + shift + up - jump to the beginning of the transcript (pi) as super+shift+up
  {
    key = "UpArrow",
    mods = "CMD|SHIFT",
    action = wezterm.action.SendString("\x1b[1;10A"),
  },

  -- option + del - delete previous word
  {
    key = "Backspace",
    mods = "OPT",
    action = wezterm.action.SendKey({ key = "Backspace", mods = "ALT" }),
  },
  -- cmd + del - delete to the start of line
  {
    key = "Backspace",
    mods = "CMD",
    action = wezterm.action.SendKey({ key = "u", mods = "CTRL" }),
  },

  -- cmd + shift + left - move tab left
  {
    key = "LeftArrow",
    mods = "SHIFT|CMD",
    action = wezterm.action.MoveTabRelative(-1),
  },
  -- cmd + shift + right - move tab right
  {
    key = "RightArrow",
    mods = "SHIFT|CMD",
    action = wezterm.action.MoveTabRelative(1),
  },

  -- cmd +  d - split pane vertically
  {
    key = "d",
    mods = "CMD",
    action = wezterm.action_callback(function(window, pane)
      if is_neovim_process(pane) then
        window:perform_action({ SendKey = { key = "d", mods = "ALT" } }, pane)
      else
        window:perform_action(
          wezterm.action.SplitPane({
            direction = "Right",
            size = { Percent = 50 },
          }),
          pane
        )
      end
    end),
  },
  -- cmd + shift d - split pane vertically
  {
    key = "d",
    mods = "SHIFT|CMD",
    action = wezterm.action_callback(function(window, pane)
      window:perform_action(
        wezterm.action.SplitPane({
          direction = "Down",
          size = { Percent = 50 },
        }),
        pane
      )
    end),
  },
  -- cmd + ] - switch to next pane
  {
    key = "]",
    mods = "CMD",
    action = wezterm.action_callback(function(window, pane)
      if is_neovim_process(pane) then
        window:perform_action({ SendKey = { key = "]", mods = "ALT" } }, pane)
      else
        window:perform_action(wezterm.action.ActivatePaneDirection("Next"), pane)
      end
    end),
  },
  -- cmd + [ - switch to previous pane
  {
    key = "[",
    mods = "CMD",
    action = wezterm.action_callback(function(window, pane)
      if is_neovim_process(pane) then
        window:perform_action({ SendKey = { key = "[", mods = "ALT" } }, pane)
      else
        window:perform_action(wezterm.action.ActivatePaneDirection("Prev"), pane)
      end
    end),
  },

  -- cmd + k - clear terminal
  {
    key = "k",
    mods = "CMD",
    action = wezterm.action_callback(function(window, pane)
      if is_neovim_process(pane) then
        window:perform_action({ SendKey = { key = "k", mods = "ALT" } }, pane)
      else
        window:perform_action(wezterm.action.ClearScrollback("ScrollbackAndViewport"), pane)
      end
    end),
  },

  -- shift + enter - newline for the pi prompt
  {
    key = "Enter",
    mods = "SHIFT",
    action = wezterm.action.SendString("\x1b[13;2u"),
  },

  -- cmd + shift + c - alt + shift + c inside neovim
  {
    key = "c",
    mods = "SHIFT|CMD",
    action = wezterm.action_callback(function(window, pane)
      if is_neovim_process(pane) then
        window:perform_action({ SendKey = { key = "c", mods = "ALT|SHIFT" } }, pane)
      end
    end),
  },

  -- cmd + p - copy all
  {
    key = "p",
    mods = "CMD",
    action = wezterm.action_callback(function(window, pane)
      if is_neovim_process(pane) then
        window:perform_action({ SendKey = { key = "c", mods = "ALT" } }, pane)
      else
        local selected = pane:get_lines_as_text(pane:get_dimensions().scrollback_rows)
        window:copy_to_clipboard(selected, "Clipboard")
      end
    end),
  },
}

-- guard test status dot in the tab title, fed by the `guard_status` user var
-- that ~/.guard.rb emits: red (failed) wins over yellow (running) over green
-- (passed), so a tab with several guard panes shows the worst state.
local GUARD_STATUS_COLORS = {
  fail = "#ee5849",
  running = "#e0cd63",
  pass = "#75a774",
}
local GUARD_STATUS_PRIORITY = { "fail", "running", "pass" }

local OVERMIND_TITLE_COLOR = "#c4a7e7"

-- pi prefixes the pane title with a braille spinner while it is working, fed by the
-- ~/.pi/agent/extensions/titlebar-spinner extension: any braille codepoint in the title
-- is the "busy" signal, so the frame list is not duplicated here.
local BUSY_TITLE_COLOR = GUARD_STATUS_COLORS.running
-- the mauve of the theme's accent (the `Agents` label of the subagent tree), for a tab
-- whose session has a running subagent; the `pi_subagents` user var ("1" or "0" — wezterm
-- never deletes a var, and an empty string is truthy in Lua) tells it from the main
-- agent's own spinner.
local SUBAGENTS_TITLE_COLOR = "#ca9ee6"
-- the theme's peach, for ask_user_question waiting on an answer
local QUESTION_TITLE_COLOR = "#ef9f76"

-- pi paints the editor border and the `thinking` segment of its powerline bar with
-- the thinking-level colour; the tab takes the same colours. The level arrives as the
-- `pi_thinking` user var, set by ~/.pi/agent/extensions/tab-thinking-level.ts, so the
-- pane title stays clean. Levels the powerline theme does not colour stay uncoloured.
local PI_THINKING_LEVEL_COLORS = {
  low = "#85c1dc",
  high = "#5fbf5f",
  max = "#e78284",
}

local function agent_busy(title)
  for _, codepoint in utf8.codes(title) do
    if codepoint >= 0x2800 and codepoint <= 0x28FF then
      return true
    end
  end

  return false
end

local function question_pending(title)
  return title:sub(1, 1) == "?"
end

local function title_color(tab)
  local title = tab.active_pane.title
  if question_pending(title) then
    return QUESTION_TITLE_COLOR
  end

  if agent_busy(title) then
    if tab.active_pane.user_vars.pi_subagents == "1" then
      return SUBAGENTS_TITLE_COLOR
    end

    return BUSY_TITLE_COLOR
  end

  if title:find("overmind", 1, true) then
    return OVERMIND_TITLE_COLOR
  end
end

local function tab_state(tab)
  local unseen_output = false
  local guard_statuses = {}

  for _, pane in ipairs(tab.panes) do
    if pane.has_unseen_output then
      unseen_output = true
    end
    local status = pane.user_vars.guard_status
    if status then
      guard_statuses[status] = true
    end
  end

  local guard_color
  for _, status in ipairs(GUARD_STATUS_PRIORITY) do
    if guard_statuses[status] then
      guard_color = GUARD_STATUS_COLORS[status]
      break
    end
  end

  return unseen_output, guard_color
end

-- NB: max_width (tab_max_width, 16 by default) is deliberately ignored — the
-- built-in title formatter doesn't apply it either, and honouring it squeezes
-- every tab down to a few characters.
wezterm.on("format-tab-title", function(tab)
  local unseen_output, guard_color = tab_state(tab)

  local title = tab.tab_title
  if title == nil or #title == 0 then
    title = tab.active_pane.title
  end
  title = string.format("%d: %s%s", tab.tab_index + 1, unseen_output and "* " or "", title)

  local color = title_color(tab) or PI_THINKING_LEVEL_COLORS[tab.active_pane.user_vars.pi_thinking]

  if guard_color == nil and color == nil then
    return title
  end

  local cells = {}
  if guard_color ~= nil then
    table.insert(cells, { Foreground = { Color = guard_color } })
    table.insert(cells, { Text = "●" })
    table.insert(cells, "ResetAttributes")
    table.insert(cells, { Text = " " })
  end

  if color ~= nil then
    table.insert(cells, { Foreground = { Color = color } })
  end
  table.insert(cells, { Text = title })
  return cells
end)
-- cmd + z - undo (pi editor, zsh readline) as ctrl+_
table.insert(config.keys, {
  key = "z",
  mods = "CMD",
  action = wezterm.action.SendString("\x1f"),
})

return config

