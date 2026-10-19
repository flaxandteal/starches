{{#each ha.names}}
- {{ name_value }}
{{/each}}

$$$

{{#each ha.addresses}}
{{ street }}, {{ suburb }}, {{ postcode }}, {{ county }}
{{/each}}

{{#each ha.descriptions}}
{{{ description }}}
{{/each}}
