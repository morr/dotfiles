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
-- is the "busy" signal, so the frame list is not duplicated here. A busy tab takes
-- the colour of its thinking level, like an idle one.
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

  if agent_busy(title) and tab.active_pane.user_vars.pi_subagents == "1" then
    return SUBAGENTS_TITLE_COLOR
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

-- Saved layout and pi sessions, restored on the next launch (Cmd+Q, then a new WezTerm).
--
-- The layout is written to a JSON file as it changes: every pane's working directory and place in
-- its tab, the active tab and pane, the window's size, the resume command of the pi session running
-- in the pane, and the line its shell was running. The pi command comes from
-- ~/.pi/agent/extensions/session-resume.ts as the `pi_resume` user var — the `pi-bolt --session <id>`
-- pi itself prints on exit — and the extension keeps it only while pi runs: it clears the var when
-- the user quits pi and leaves it when the terminal kills pi, which is when it is needed. The shell
-- line comes from .zshrc as the `shell_command` var, set before the command runs and cleared before
-- the next prompt. This build has no `gui-exit` event, so the file is rewritten as the layout
-- changes — on every change of either var and once a second from `update-status`, with a two-second
-- timer as the fallback — and only when the snapshot differs from what the file holds.
--
-- On `gui-startup` the windows come back in their order: each tab with its splits and active pane,
-- the active tab selected, the window's size and fullscreen state, and `cd <dir> && pi-bolt --session
-- <id>` typed into the panes that ran pi. A pane that ran something else gets its line back the way
-- the line deserves: a program that is the same after a restart is typed and entered, anything else
-- is typed and left at the prompt, to run or to clear. Which desktop (Space) a window was on is the
-- system's to place, not WezTerm's: the windows open on the current one.
local SESSIONS_FILE = os.getenv("WEZTERM_SESSIONS_FILE") -- a second instance under test keeps its own
  or wezterm.home_dir .. "/.local/share/wezterm/sessions.json"
local SESSIONS_DIR = SESSIONS_FILE:match("^(.*)/[^/]*$")
local RESUME_VAR = "pi_resume"
local COMMAND_VAR = "shell_command"
local SAVE_INTERVAL_SECONDS = 2
-- A resume command may run pi under either of its two executables on this machine, and nothing else.
local TRUSTED_PROGRAMS = { pi = true, ["pi-bolt"] = true }
-- The programs a pane comes back running, besides pi: viewers and TUIs whose whole state is the
-- directory and the arguments they were started with. A server or a runner with a log of its own
-- does not: its state is gone with the log, so its line is typed and left at the prompt.
local RESUMABLE_COMMANDS = {
  htop = true,
  lazygit = true,
  less = true,
  man = true,
  nvim = true,
  top = true,
  tail = true,
  vim = true,
  watch = true,
}

local function log(message)
  wezterm.log_info("sessions: " .. message)
end

-- The resume command of the pi session in the pane, or nil: none, or one not trusted. The command
-- is typed into a shell, so its program is pi, its directory is absolute, and no word of it carries a
-- character a shell would read.
local function resume_command(pane)
  local value = pane:get_user_vars()[RESUME_VAR]
  if value == nil or value == "" then
    return nil
  end

  local ok, command = pcall(wezterm.json_parse, value)
  if not ok then
    log("unparsable " .. RESUME_VAR .. ": " .. tostring(command))
    return nil
  end

  local trusted = type(command) == "table"
      and command.argv ~= nil
      and TRUSTED_PROGRAMS[command.argv[1]] ~= nil
      and type(command.cwd) == "string"
      and command.cwd:sub(1, 1) == "/"
  if trusted then
    for _, word in ipairs(command.argv) do
      if type(word) ~= "string" or word:find("[%c\"'`$;|&<>(){}]") then
        trusted = false
        break
      end
    end
  end
  if not trusted then
    log("not trusted, the pane comes back as a shell: " .. value)
    return nil
  end

  return command
end

local function pane_cwd(pane)
  local url = pane:get_current_working_dir()
  local path = url and url.file_path
  return (type(path) == "string" and path) or nil
end

-- The line the pane's shell was running, as typed, or nil at a prompt. `run` is true for a program of
-- RESUMABLE_COMMANDS with plain arguments: `VAR=value` assignments may come first, and nothing else
-- may — a `cd … &&` or a pipeline makes the line one to leave at the prompt. The line is typed into
-- the shell as it stands, so this is also what keeps a forged var from running anything: a var can
-- be set by anything that writes to the pane.
local function pane_command(pane)
  local line = pane:get_user_vars()[COMMAND_VAR]
  if line == nil or line == "" then
    return nil
  end

  line = line:gsub("%c+", " ")
  local words = {}
  for word in line:gmatch("%S+") do
    table.insert(words, word)
  end
  local index = 1
  while words[index] ~= nil and words[index]:match("^[%w_]+=") do
    index = index + 1
  end
  local program = words[index] and words[index]:match("([^/%\\]+)$") or nil
  local run = program ~= nil
      and RESUMABLE_COMMANDS[program] == true
      and not line:find("[;|&<>()`$]")
  return { line = line, run = run }
end

-- The layout as data: a window is its terminal area in pixels, its fullscreen state, its tabs and
-- the active one; a tab is its panes with the cells each covers, which is enough to rebuild the
-- splits.
local function snapshot()
  local windows = {}
  for _, window in ipairs(wezterm.mux.all_windows()) do
    local dimensions = window:gui_window():get_dimensions()
    local active_tab_id = window:active_tab() and window:active_tab():tab_id()
    local tabs, active_tab = {}, 0
    for index, tab in ipairs(window:tabs()) do
      if tab:tab_id() == active_tab_id then
        active_tab = index - 1
      end

      local panes = {}
      for _, info in ipairs(tab:panes_with_info()) do
        local resume = resume_command(info.pane)
        table.insert(panes, {
          cwd = pane_cwd(info.pane),
          resume = resume,
          -- Under pi the shell's line is pi's own command, already kept above.
          command = (resume == nil) and pane_command(info.pane) or nil,
          active = info.is_active,
          zoomed = info.is_zoomed,
          left = info.left,
          top = info.top,
          width = info.width,
          height = info.height,
        })
      end
      table.insert(tabs, { panes = panes })
    end

    table.insert(windows, {
      size = { dimensions.pixel_width, dimensions.pixel_height },
      fullscreen = dimensions.is_full_screen,
      active_tab = active_tab,
      tabs = tabs,
    })
  end
  return { windows = windows }
end

local last_saved
local made_sessions_dir = false

local function save_layout()
  local ok, text = pcall(function()
    return wezterm.json_encode(snapshot())
  end)
  if not ok then
    wezterm.log_error("sessions: snapshot failed: " .. tostring(text))
    return
  end
  if text == last_saved then
    return
  end

  local file, err = io.open(SESSIONS_FILE .. ".tmp", "w")
  if file == nil and not made_sessions_dir then
    made_sessions_dir = true
    wezterm.exec_child_process({ "/bin/mkdir", "-p", SESSIONS_DIR })
    file, err = io.open(SESSIONS_FILE .. ".tmp", "w")
  end
  if file == nil then
    wezterm.log_error("sessions: cannot write " .. SESSIONS_FILE .. ": " .. tostring(err))
    return
  end
  file:write(text)
  file:close()
  os.rename(SESSIONS_FILE .. ".tmp", SESSIONS_FILE)
  last_saved = text
end

local function schedule_save()
  wezterm.time.call_after(SAVE_INTERVAL_SECONDS, function()
    save_layout()
    schedule_save()
  end)
end

wezterm.on("user-var-changed", function(_, _, name, _)
  if name == RESUME_VAR or name == COMMAND_VAR then
    save_layout()
  end
end)

-- `update-status` reaches the config every second while a window is open, so a change is saved
-- within a second of it; the timer above is the fallback for a config without that handler.
wezterm.on("update-status", function()
  save_layout()
end)

local function shell_quote(word)
  return "'" .. word:gsub("'", "'\\''") .. "'"
end

-- `cd <dir> && <command>`: the directory is the session's own, so pi resumes in it even where the
-- shell started elsewhere, and a directory that is gone keeps pi from starting in the wrong one.
local function resume_line(command)
  local words = { "cd", shell_quote(command.cwd), "&&" }
  for _, word in ipairs(command.argv) do
    table.insert(words, shell_quote(word))
  end
  return table.concat(words, " ") .. "\n"
end

local function spawn_cwd(pane)
  return (pane.resume and pane.resume.cwd) or pane.cwd or nil
end

-- Rebuild the splits of one tab in `parent` from the cells each saved pane covered: the divider is
-- the first edge — left to right, then top to bottom — that no pane crosses, and the panes on each
-- side are placed recursively; each saved pane keeps the pane it got. A layout the edges do not
-- explain falls back to splitting the first pane off.
local function place_panes(parent, panes)
  if #panes == 0 then
    return
  elseif #panes == 1 then
    panes[1].pane = parent
    return
  end

  local function split_at(axis_start, axis_end)
    local edges, seen = {}, {}
    for _, p in ipairs(panes) do
      if not seen[p[axis_end]] then
        seen[p[axis_end]] = true
        table.insert(edges, p[axis_end])
      end
    end
    table.sort(edges)
    for _, edge in ipairs(edges) do
      local before, after, crosses = {}, {}, false
      for _, p in ipairs(panes) do
        if p[axis_end] <= edge then
          table.insert(before, p)
        elseif p[axis_start] >= edge then
          table.insert(after, p)
        else
          crosses = true
          break
        end
      end
      if not crosses and #before > 0 and #after > 0 then
        local origin = math.huge
        for _, p in ipairs(panes) do
          origin = math.min(origin, p[axis_start])
        end
        local extent = edge - origin
        for _, p in ipairs(panes) do
          extent = math.max(extent, p[axis_end] - origin)
        end
        return before, after, (edge - origin) / extent
      end
    end
  end

  local before, after, share = split_at("left", "right")
  local direction = "Right"
  if before == nil then
    before, after, share = split_at("top", "bottom")
    direction = "Down"
  end
  if before == nil then
    before, after, share = { panes[1] }, { table.unpack(panes, 2) }, 0.5
  end

  local other = parent:split({
    direction = direction,
    size = 1 - share,
    cwd = spawn_cwd(after[1]),
  })
  place_panes(parent, before)
  place_panes(other, after)
end

local function restore_tab(tab, pane, saved)
  local panes = {}
  for _, saved_pane in ipairs(saved.panes) do
    local left, top = saved_pane.left or 0, saved_pane.top or 0
    table.insert(panes, {
      left = left,
      top = top,
      right = left + (saved_pane.width or 1),
      bottom = top + (saved_pane.height or 1),
      cwd = saved_pane.cwd,
      resume = saved_pane.resume,
      command = saved_pane.command,
      active = saved_pane.active,
      zoomed = saved_pane.zoomed,
    })
  end

  place_panes(pane, panes)
  for _, p in ipairs(panes) do
    if p.pane ~= nil then
      if p.resume ~= nil then
        p.pane:send_text(resume_line(p.resume))
      elseif p.command ~= nil then
        p.pane:send_text(p.command.line .. (p.command.run and "\n" or ""))
      end
      if p.active then
        p.pane:activate()
      end
      if p.zoomed then
        tab:set_zoomed(p.pane:pane_id(), true)
      end
    end
  end
end

local function read_layout()
  local file = io.open(SESSIONS_FILE, "r")
  if file == nil then
    return nil
  end
  local text = file:read("a")
  file:close()
  local ok, state = pcall(wezterm.json_parse, text)
  if not ok or type(state) ~= "table" or type(state.windows) ~= "table" then
    wezterm.log_error("sessions: unreadable " .. SESSIONS_FILE .. ": " .. tostring(state))
    return nil
  end
  return state
end

-- The terminal area is set to its saved pixels; the tab bar is not in them, so a second later the
-- area is measured and the difference is added to the window.
local function restore_size(gui, saved)
  local width, height = saved[1], saved[2]
  gui:set_inner_size(width, height)
  for _, delay in ipairs({ 1, 2 }) do
    wezterm.time.call_after(delay, function()
      local dimensions = gui:get_dimensions()
      if dimensions.pixel_width > 0 and dimensions.pixel_height > 0 then
        width = width + (saved[1] - dimensions.pixel_width)
        height = height + (saved[2] - dimensions.pixel_height)
        gui:set_inner_size(width, height)
      end
    end)
  end
end

wezterm.on("gui-startup", function(cmd)
  schedule_save()

  local explicit = cmd ~= nil and type(cmd.args) == "table" and #cmd.args > 0
  local state = (not explicit) and read_layout() or nil
  if state == nil or #state.windows == 0 then
    -- Nothing saved, or `wezterm start -- <program>`: the usual start.
    wezterm.mux.spawn_window(cmd or {})
    return
  end

  local spawned = 0
  for _, saved_window in ipairs(state.windows) do
    local window
    for _, saved_tab in ipairs(saved_window.tabs or {}) do
      if type(saved_tab.panes) == "table" and #saved_tab.panes > 0 then
        local tab, pane
        if window == nil then
          tab, pane, window = wezterm.mux.spawn_window({ cwd = spawn_cwd(saved_tab.panes[1]) })
        else
          tab, pane = window:spawn_tab({ cwd = spawn_cwd(saved_tab.panes[1]) })
        end
        restore_tab(tab, pane, saved_tab)
      end
    end

    if window ~= nil then
      spawned = spawned + 1
      local gui = window:gui_window()
      if type(saved_window.size) == "table" and saved_window.size[1] and saved_window.size[2] then
        restore_size(gui, saved_window.size)
      end
      if saved_window.fullscreen then
        gui:toggle_fullscreen()
      end
      local active = window:tabs()[(saved_window.active_tab or 0) + 1]
      if active ~= nil then
        active:activate()
      end
    end
  end

  if spawned == 0 then
    wezterm.mux.spawn_window(cmd or {})
  end
  log("restored " .. spawned .. " window(s) from " .. SESSIONS_FILE)
end)

return config

