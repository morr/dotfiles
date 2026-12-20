#!/bin/zsh
# Re-applies the local patches to the npm packages pi installs: `pi update` and a reinstall of an
# extension replace them with the pristine ones. Each directory under patches/ is a package path
# with "/" written as "+".
set -u
here=${0:A:h}
failed=0
for dir in $here/*/; do
	package=${${dir%/}:t}
	package=${package/+/\/}
	target=${PI_AGENT_DIR:-$HOME/.pi/agent}/npm/node_modules/$package
	for patch_file in $dir*.patch; do
		name="$package: ${patch_file:t}"
		# BSD patch asks and exits 0 on a reverse dry run, so the applied state is read off the added lines.
		applied=1
		while IFS= read -r line; do
			[[ $line == '+'* && $line != '+++ '* ]] || continue
			grep -rqF -- "${line#+}" "$target" || { applied=0; break; }
		done < "$patch_file"
		if [ ! -d "$target" ]; then
			echo "MISSING  $name — $target is not installed"
			failed=1
		elif [ $applied = 1 ]; then
			echo "kept     $name"
		elif patch -f -p1 --dry-run -d "$target" < "$patch_file" > /dev/null 2>&1; then
			patch -p1 -d "$target" < "$patch_file"
			echo "applied  $name"
		else
			echo "CONFLICT $name — the package changed, port the patch by hand"
			failed=1
		fi
	done
done
exit $failed
