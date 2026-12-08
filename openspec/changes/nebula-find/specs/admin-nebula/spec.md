# Spec Delta

## ADDED Requirements

### Requirement: The owner can find a drawn page or directory

The nebula MUST offer a text field that searches only titles, directory ids, and `source/slug` paths in the current graph. It MUST NOT search page bodies, include ghost labels, or call another endpoint. The field MUST be disabled when the graph is absent or its read failed.

#### Scenario: A truncated graph searches only what is drawn

- **WHEN** the graph is marked truncated and the owner searches
- **THEN** matches come only from the drawn pages and directories, and the search scope notice remains visible alongside the results, including on narrow screens

### Requirement: Search shows ordered graph matches

Comparison MUST ignore surrounding whitespace and case. An empty query MUST show no matches. The field MUST list at most 8 matches in this order: exact path, exact title, title containing the query, path containing the query, exact directory id, then directory id containing the query. Ties MUST preserve graph order. A page row MUST show its title and `source/slug`. A directory row MUST show only its id. No match MUST leave the camera and selection unchanged.

#### Scenario: An exact path outranks a partial title

- **WHEN** the drawn graph contains `notes/shanghai` titled `上海` and another page titled `上海笔记`, and the owner searches `notes/shanghai`
- **THEN** `notes/shanghai` is the first match

#### Scenario: No match leaves the view alone

- **WHEN** the owner searches for a name that is not among the drawn pages or directories
- **THEN** the list says there is no match, and neither the camera nor the current selection changes

### Requirement: Search supports keyboard navigation

Arrow keys MUST move the highlight and keep the highlighted row visible within the list. Enter MUST choose the highlighted row, defaulting to the first. The first Escape MUST close the list, and the next Escape MUST clear the query. These keys MUST remain available to the input method during text composition.

#### Scenario: Confirming an input method candidate

- **WHEN** the owner presses Enter to confirm a candidate during text composition
- **THEN** the search does not choose a result or clear the query

### Requirement: Choosing a match opens the existing drawer

Choosing a row MUST use the existing selection to open the drawer, clear the query, and close the list. The target MUST be framed when WebGL is available, and the drawer MUST also open without WebGL. The search controls MUST be inert while the modal drawer is open.

#### Scenario: Choosing a page frames it

- **WHEN** the owner chooses a page match
- **THEN** the view frames that page, the drawer opens, and the query is cleared

#### Scenario: Closing a drawer after rotating the sky

- **WHEN** the owner drags the sky, chooses a search result, and clicks the drawer close button or backdrop
- **THEN** the drawer closes

### Requirement: Search and sky gestures are independent

Pressing the sky MUST NOT close the list. Typing or dragging inside the field MUST NOT turn the sky, and a double-click inside the field MUST NOT return to the overview.

#### Scenario: Dragging within the search field

- **WHEN** the owner drags within the search field or its results
- **THEN** the sky does not turn

## MODIFIED Requirements

### Requirement: Incomplete graph is labeled

The graph response MUST include every live page and link until a stated cap. If the cap is exceeded, the response MUST say it is truncated and the sky MUST say it is incomplete. A truncated sky MUST NOT be presented as the full map. Search on a truncated sky MUST say that it covers only the pages and directories already drawn.

#### Scenario: Truncation is visible

- **WHEN** the live graph exceeds the cap
- **THEN** the response is marked truncated and the sky says it is not complete
