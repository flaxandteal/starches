---
model: CHANGE-ME  # set this to the Arches model name
---

## Asset Overview

### IDs
- Place Reference: resourceid

### Names
- Place Name: monument_name, where monument_name_use_type is Primary, else the first
- Alternative Name: monument_name, the rest

### Item Type
- Place Type: monument_type

### Address
- Local Government Area: county_value
- Street Address: street_value
- Suburb: town_or_city_value
- Postcode: postcode_value

### Real Property Description (Lot on Plan)

<!-- TODO: convert by hand (value is not a single alias)
{{#each ha.location_data.area_assignments.area_assignment }}
{{#each lot_on_plan }}
[Lot on Plan] {{ lot }}/{{ plan }}
{{/each}}
{{/each}}
-->

<!-- TODO: convert by hand (condition uses the helper "clean")
{{#each ha.descriptions}}
{{#if (equal (clean description_type) "Summary") }}
{{#if (clean description) }}
:: {{ clean description_type }} ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}
-->

### Statement of Cultural Heritage Significance (Criteria)

<!-- TODO: convert by hand (line is not a field, a group or plain HTML)
{{#each ha.designation_and_protection_assignment }}
{{#if local_heritage_list_criteria_type }}
<h3>Criterion {{ local_heritage_list_criteria_type }}</h3>
{{/if}}

{{{ designation_names.designation_name }}}

{{/each}}
-->

<!-- TODO: convert by hand (condition uses the helper "clean")
{{#each ha.descriptions}}
{{#if (equal (clean description_type) "History") }}
{{#if (clean description) }}
:: {{ clean description_type }} ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}
-->

<!-- TODO: convert by hand (condition uses the helper "clean")
{{#each ha.descriptions}}
{{#if (equal (clean description_type) "Description") }}
{{#if (clean description) }}
:: {{ clean description_type }} ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}
-->

<!-- TODO: convert by hand (condition uses the helper "clean")
{{#each ha.descriptions}}
{{#if (equal (clean description_type) "Reference") }}
{{#if (clean description) }}
:: References ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}
-->

<!-- TODO: convert by hand (condition uses the helper "clean")
{{#each ha.descriptions}}
{{#if (equal (clean description_type) "Boundary Description") }}
{{#if (clean description) }}
:: {{ clean description_type }} ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}
-->

<!-- TODO: convert by hand (condition uses the helper "clean")
{{#each ha.descriptions}}
{{#if (equal (clean description_type) "Process Statement") }}
{{#if (clean description) }}
:: {{ clean description_type }} ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}
-->

## Asset Location

### Address
- Local Government Area: county_value
- Street Address: street_value
- Suburb: town_or_city_value
- Postcode: postcode_value

<!-- TODO: convert by hand (condition uses the helper "or")
{{#each ha.location_data.geometry}}
{{#if (or (equal (clean feature_shape) "Centroid") (equal (clean feature_shape) "Feature")) }}
{{#if geospatial_coordinates }}
::Location on Map::
[Coordinates (WGS84)] {{ pointToCoords geospatial_coordinates }} ({{ clean feature_shape }})

{{#if (or coordinate_system.coordinate_system_value spatial_accuracy_qualifier capture_scale.capture_scale_metatype) }}
<p class="govuk-hint govuk-!-font-size-14">
Spatial record:
{{#if coordinate_system.coordinate_system_value }}{{ clean coordinate_system.coordinate_system_value }}{{/if}}
{{#if spatial_accuracy_qualifier }} · accuracy {{ clean spatial_accuracy_qualifier }}{{/if}}
{{#if capture_scale.capture_scale_metatype }} · captured at {{ clean capture_scale.capture_scale_metatype }}{{/if}}
</p>
{{/if}}
::end::
{{/if}}
{{/if}}
{{/each}}
-->

## Asset Further Information

### Type
- Type: monument_type

### Themes
- Theme: functional_type

<!-- TODO: convert by hand (condition uses the helper "any")
{{#if (any ha.construction_phases "construction_phase_timespan") }}
:: Construction Period ::
{{#each ha.construction_phases}}
{{#if construction_phase_timespan }}
{{#if construction_phase_timespan.construction_phase_start_date }}
{{{ construction_phase_timespan.construction_phase_start_date }}} - {{{ construction_phase_timespan.construction_phase_end_date }}}
{{else}}
{{#if construction_phase_timespan.construction_phase_end_date }}
{{{ construction_phase_timespan.construction_phase_start_date }}} - {{{ construction_phase_timespan.construction_phase_end_date }}}
{{/if}}
{{/if}}
{{/if}}
{{ phase_classification.phase_classification_description.phase_description }}<br/>

{{/each}}
::end::
{{/if}}
-->

<!-- TODO: convert by hand (condition uses the helper "any")
{{#if (any ha.construction_phases "cultural_period") }}
::Historical Period::
{{#each ha.construction_phases }}
{{#if cultural_period }}
[Historical Period] {{{ cultural_period }}}
{{/if}}
{{/each}}
::end::
{{/if}}
-->

<!-- TODO: convert by hand (condition uses the helper "any")
{{#if (any ha.construction_phases "style") }}
::Style::
{{#each ha.construction_phases }}
{{#if style }}
[Cultural Period] {{{ style }}}
{{/if}}
{{/each}}
::end::
{{/if}}
-->

<!-- TODO: convert by hand (condition uses ".length")
{{#if ha.associated_actors.length}}
::People::
{{#each ha.associated_actors }}
[{{#if associated_actor.role_type }} {{{ associated_actor.role_type }}} {{else}} Related Person {{/if}}] {{#if associated_actor.actor }} {{{ associated_actor.actor }}} {{else}} (untitled) {{/if}}
{{/each}}
::end::
{{/if}}
-->
