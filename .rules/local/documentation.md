# Documentation shape (this repository)

The core rules say documentation moves with the code. These are the paths and the shape here.

- **`docs/product-requirements.md` is unnumbered `# ` sections in file order:** the requirement in prose,
  then its `+` implementation notes, each naming the ticket that added it. A new capability joins the
  matching group as a new section rather than adding a group, and `pytest backend/tests/test_docs.py`
  fails when a `# ` heading is not one of the titles it asserts - the test holds the list, so the titles
  are corrected there and the page follows.
- **The README is the front page and stays under 15 KB:** what the app is, the screenshot, the
  architecture map, the REST route table, a quick start and links. Detail goes to `docs/`, which
  `docs/README.md` indexes; every document listed there is linked from it, and every relative link and
  image path resolves.
- **The documentation tests are the gate:** `pytest backend/tests/test_docs.py` holds the page shape,
  the index, the README size and every relative link; `backend/tests/test_version.py` the version trail
  and `backend/tests/test_requirements_sync.py` the compiled pins.
