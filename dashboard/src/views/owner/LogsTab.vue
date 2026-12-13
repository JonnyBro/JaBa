<script setup lang="ts">
import { ownerLogsSocketUrl } from "@/api";
import LogViewer from "@/components/owner/LogViewer.vue";

const LEVELS = ["ERROR", "WARN", "INFO", "READY", "LOG", "CMD", "DEBUG"];
</script>

<template>
	<LogViewer :url="ownerLogsSocketUrl()" :levels="LEVELS" />
</template>
