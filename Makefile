# ArticleSalad: plain text in, static site out (docs/).
PY   ?= python3
PORT ?= 8000

.PHONY: build serve new clean

build:            ## render recipes/, plan.txt, seasonal.txt into docs/
	$(PY) build.py

serve: build      ## preview at http://localhost:$(PORT)/
	$(PY) -m http.server $(PORT) --directory docs

new:              ## make new slug=apple-crisp title="Apple Crisp"
	@test -n "$(slug)" || { echo 'usage: make new slug=apple-crisp title="Apple Crisp"'; exit 1; }
	@test ! -e recipes/$(slug).txt || { echo "recipes/$(slug).txt already exists"; exit 1; }
	@sed 's/^title: TITLE$$/title: $(or $(title),$(slug))/' templates/recipe-skeleton.txt > recipes/$(slug).txt
	@echo "created recipes/$(slug).txt"

clean:
	rm -rf docs
