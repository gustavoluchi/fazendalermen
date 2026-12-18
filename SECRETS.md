# Local secrets on Linux

## Finish setup on this computer

SOPS and age are installed in `~/.local/bin`. Your original `.env` is still here. All 13 settings have been copied into `secrets.enc.json` and verified. **Back up the private key before deleting anything.**

1. Open your password manager. Create a secure item named “Fazenda Lermen age key”.
2. Attach the file `~/.config/sops/age/keys.txt` to that item. In the Linux file picker press Ctrl+L, paste the path and press Enter. Save the item. Anyone with this file can decrypt the settings.
3. Download the attachment into a private folder on an encrypted drive. In a terminal, run the following, replacing the quoted path with the downloaded file's actual path. Keep the quotes.

```sh
cd ~/dev/2027/fazendalermen
cmp "$HOME/.config/sops/age/keys.txt" "/path/to/downloaded/keys.txt" && echo "Backup matches"
```

4. Only continue if you see **Backup matches**. Remove the extra downloaded copy from the drive. Keep the password manager attachment and the original key under `~/.config`.
5. Check that the encrypted settings work. This should print “Settings loaded” without showing any values.

```sh
sops exec-env secrets.enc.json 'test -n "$PAYLOAD_SECRET" && test -n "$DATABASE_URL" && echo "Settings loaded"'
```

6. If both checks passed and you haven't changed `.env` since migration, remove the plaintext file. Type **y** when prompted. Until then Next.js can still read it, and plain `pnpm dev` can use stale settings.

```sh
rm -i .env
```

## Every time you work

With Docker running, open a terminal and run one line at a time.

```sh
cd ~/dev/2027/fazendalermen
pnpm db:up
pnpm dev:secure
```

Open http://localhost:3000. Press Ctrl+C to stop the app, then run `pnpm db:down` to stop PostgreSQL and keep your data.

For other local commands, put the command inside the quotes, for example `sops exec-env secrets.enc.json 'pnpm build'`. SOPS passes values to the process without creating a plaintext environment file. Child processes can see them. Docker stores container settings, and browser bundles can expose `NEXT_PUBLIC_` values. Keep private credentials out of those variables.

## Change one setting

Use Bash or Zsh. Replace SITE_NAME with the variable name from `.env.example`. Paste the new value without quotes when prompted and press Enter. Nothing appears while you type. Restart the app afterward.

```sh
(
  printf 'New value: '
  IFS= read -rs value || exit 1
  printf '\n'
  printf '%s' "$value" | node -e 'process.stdout.write(JSON.stringify(require("fs").readFileSync(0,"utf8")))' |
    sops set --value-stdin secrets.enc.json '["SITE_NAME"]'
)
```

Use a complete DATABASE_URL. SOPS will leave `${POSTGRES_PASSWORD}` literal. Changing POSTGRES_PASSWORD alone won't update an existing database. Avoid redirecting decrypted output to a file or using an editor that saves plaintext temporary files.

## Restore on another Linux x86-64 computer

1. Clone the repository. Install Node, pnpm and Docker. Install [SOPS](https://github.com/getsops/sops/releases/tag/v3.13.3) and [age](https://github.com/FiloSottile/age/releases/tag/v1.4.0) with the following block.

```sh
(
  set -eu
  cd "$(mktemp -d)"
  curl -fsSL https://github.com/getsops/sops/releases/download/v3.13.3/sops-v3.13.3.linux.amd64 -o sops
  curl -fsSL https://github.com/FiloSottile/age/releases/download/v1.4.0/age-v1.4.0-linux-amd64.tar.gz -o age.tar.gz
  echo 'e5bec3346a873ae91d871550f3e698c1aad962aff462a080e40f25fde17fef6b  sops
63d2f666efd5456eff86c956449ecb322f2b6eb6c5a5af4714ebb318650867cd  age.tar.gz' | sha256sum -c -
  tar xzf age.tar.gz
  mkdir -p ~/.local/bin
  install sops age/age age/age-keygen ~/.local/bin/
)
export PATH="$HOME/.local/bin:$PATH"
mkdir -p ~/.config/sops/age
chmod 700 ~/.config/sops/age
```

2. Restore the password manager attachment directly to `~/.config/sops/age/keys.txt`. If a key already exists, keep it and restore this one as `fazendalermen.txt` instead. In that case substitute that filename below and run `export SOPS_AGE_KEY_FILE="$HOME/.config/sops/age/fazendalermen.txt"` in each project terminal.
3. From the cloned project folder run the following.

```sh
chmod 600 ~/.config/sops/age/keys.txt
sops exec-env secrets.enc.json 'echo "Key works"'
pnpm install
```

4. Follow “Every time you work” using the new checkout path. If decryption fails, check the restored key. A newly generated key cannot open the existing file.

Git can store `.sops.yaml` (public recipient) and `secrets.enc.json` (encrypted values, visible names). Never add the private key or plaintext settings. See the [SOPS documentation](https://getsops.io/docs/) for details.
