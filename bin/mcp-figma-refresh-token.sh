#!/bin/bash
# Figma MCP access tokens live 90 days; ZCode reads FIGMA_AUTHORIZATION from
# the env of ~/.zcode/cli/config.json's figma-remote-mcp at session start. This script refreshes the
# token via the refresh grant and rewrites that header.
# Run: ~/.zcode/cli/figma-mcp/refresh_token.sh   (then restart the ZCode session)
set -euo pipefail

BASE="$HOME/.zcode/cli/figma-mcp"
CONFIG="$HOME/.zcode/cli/config.json"

RESP=$(python3 - <<'PYEOF'
import json, os, subprocess, urllib.parse

base = os.path.expanduser('~/.zcode/cli/figma-mcp')
tokens = json.load(open(f'{base}/tokens.json'))
state = json.load(open(f'{base}/oauth_state.json'))
reg = state['registration']
body = urllib.parse.urlencode({
    'grant_type': 'refresh_token',
    'refresh_token': tokens['refresh_token'],
    'client_id': reg['client_id'],
    'client_secret': reg['client_secret'],
    'resource': 'https://mcp.figma.com/mcp',
})
out = subprocess.run(
    ['with-proxy', 'curl', '-s', '-m', '20', '-X', 'POST',
     'https://api.figma.com/v1/oauth/token',
     '-H', 'Content-Type: application/x-www-form-urlencoded',
     '-d', body],
    capture_output=True, text=True, check=True).stdout
new = json.loads(out)
assert 'access_token' in new, out
new.setdefault('refresh_token', tokens['refresh_token'])
tmp = f'{base}/tokens.json.new'
with open(tmp, 'w') as f:
    json.dump(new, f, indent=2)
os.replace(tmp, f'{base}/tokens.json')
os.chmod(f'{base}/tokens.json', 0o600)
print(new['access_token'])
PYEOF
)

python3 - "$RESP" <<'PYEOF'
import json, sys, os
token = sys.argv[1]
path = os.path.expanduser('~/.zcode/cli/config.json')
cfg = json.load(open(path))
env = cfg['mcp']['servers']['figma-remote-mcp']['env']
old = env.get('FIGMA_AUTHORIZATION', '')
env['FIGMA_AUTHORIZATION'] = f'Bearer {token}'
tmp = path + '.new'
with open(tmp, 'w') as f:
    json.dump(cfg, f, indent=2)
    f.write('\n')
os.replace(tmp, path)
os.chmod(path, 0o600)
print('config.json updated (was:', old[:20] + '...)' if old else 'config.json updated')
PYEOF

echo "OK — токен обновлён, перезапусти сессию ZCode"
