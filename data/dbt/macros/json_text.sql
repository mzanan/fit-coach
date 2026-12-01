{% macro json_text(column, key) %}
  {{ return(adapter.dispatch('json_text')(column, key)) }}
{% endmacro %}

{% macro default__json_text(column, key) %}
  json_extract_path_text({{ column }}, '{{ key }}')
{% endmacro %}

{% macro duckdb__json_text(column, key) %}
  json_extract_string({{ column }}, '$.{{ key }}')
{% endmacro %}

{% macro redshift__json_text(column, key) %}
  json_extract_path_text(json_serialize({{ column }}), '{{ key }}')
{% endmacro %}
