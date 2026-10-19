<!--section:asset-overview-->

::IDs::
[Place Reference] {{ ha.system_reference_numbers.uuid.resourceid }}
::end::

::Names::
{{#if (includes ha.monument_names "monument_name_use_type" "Primary")}}
{{! Primary name exists - use it }}
{{#each ha.monument_names}}
{{#if (equal monument_name_use_type "Primary")}}
[Place Name] {{{ monument_name }}}
{{/if}}
{{/each}}
{{#each ha.monument_names}}
{{#if (not monument_name_use_type "Primary")}}
[Alternative Name] {{{ monument_name }}}
{{/if}}
{{/each}}
{{else}}
{{! No primary found - use first as primary, rest as alternates }}
{{#each ha.monument_names}}
{{#if @first}}
[Place Name] {{{ monument_name }}}
{{else}}
[Alternative Name] {{{ monument_name }}}
{{/if}}
{{/each}}
{{/if}}
::end::

::Item Type::
{{#each ha.construction_phases}}
{{#if phase_classification.monument_type }}
{{#each phase_classification.monument_type}}
[Place Type] {{{ . }}}
{{/each}}
{{/if}}
{{/each}}
::end::

::Address::
{{#each ha.location_data.addresses }}
{{#if county.county_value }}
[Local Government Area] {{{ county.county_value }}}
{{/if}}
{{#if street.street_value }}
[Street Address] {{{ street.street_value }}}
{{/if}}
{{#if town_or_city.town_or_city_value }}
[Suburb] {{{ town_or_city.town_or_city_value }}}
{{/if}}
{{#if postcode.postcode_value }}
[Postcode] {{ postcode.postcode_value }}
{{/if}}
{{/each}}
::end::

::Real Property Description (Lot on Plan)::
{{#each ha.location_data.area_assignments.area_assignment }}
{{#each lot_on_plan }}
[Lot on Plan] {{ lot }}/{{ plan }}
{{/each}}
{{/each}}
::end::

{{#each ha.descriptions}}
{{#if (equal (clean description_type) "Summary") }}
{{#if (clean description) }}
:: {{ clean description_type }} ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}

::Statement of Cultural Heritage Significance (Criteria)::
{{#each ha.designation_and_protection_assignment }}
{{#if local_heritage_list_criteria_type }}
<h3>Criterion {{ local_heritage_list_criteria_type }}</h3>
{{/if}}

{{{ designation_names.designation_name }}}

{{/each}}
::end::

{{#each ha.descriptions}}
{{#if (equal (clean description_type) "History") }}
{{#if (clean description) }}
:: {{ clean description_type }} ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}

{{#each ha.descriptions}}
{{#if (equal (clean description_type) "Description") }}
{{#if (clean description) }}
:: {{ clean description_type }} ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}

{{#each ha.descriptions}}
{{#if (equal (clean description_type) "Reference") }}
{{#if (clean description) }}
:: References ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}

{{#each ha.descriptions}}
{{#if (equal (clean description_type) "Boundary Description") }}
{{#if (clean description) }}
:: {{ clean description_type }} ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}

{{#each ha.descriptions}}
{{#if (equal (clean description_type) "Process Statement") }}
{{#if (clean description) }}
:: {{ clean description_type }} ::
{{{ description }}}
::end::
{{/if}}
{{/if}}
{{/each}}

<!--section:asset-location-->

::Address::
{{#each ha.location_data.addresses }}
{{#if county.county_value }}
[Local Government Area] {{{ county.county_value }}}
{{/if}}
{{#if street.street_value }}
[Street Address] {{ street.street_value }}
{{/if}}
{{#if town_or_city.town_or_city_value }}
[Suburb] {{ town_or_city.town_or_city_value }}
{{/if}}
{{#if postcode.postcode_value }}
[Postcode] {{ postcode.postcode_value }}
{{/if}}
{{/each}}
::end::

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

<!--section:asset-further-information-->

::Type::
{{#each ha.construction_phases }}
{{#if phase_classification.monument_type }}
{{#each phase_classification.monument_type }}
[Type] {{{ . }}}
{{/each}}
{{/if}}
{{/each}}
::end::

::Themes::
{{#each ha.use_phase }}
{{#each use_phase_classification.functional_type }}
[Theme] {{ . }}
{{/each}}
{{/each}}
::end::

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

{{#if (any ha.construction_phases "cultural_period") }}
::Historical Period::
{{#each ha.construction_phases }}
{{#if cultural_period }}
[Historical Period] {{{ cultural_period }}}
{{/if}}
{{/each}}
::end::
{{/if}}

{{#if (any ha.construction_phases "style") }}
::Style::
{{#each ha.construction_phases }}
{{#if style }}
[Cultural Period] {{{ style }}}
{{/if}}
{{/each}}
::end::
{{/if}}

{{#if ha.associated_actors.length}}
::People::
{{#each ha.associated_actors }}
[{{#if associated_actor.role_type }} {{{ associated_actor.role_type }}} {{else}} Related Person {{/if}}] {{#if associated_actor.actor }} {{{ associated_actor.actor }}} {{else}} (untitled) {{/if}}
{{/each}}
::end::
{{/if}}

