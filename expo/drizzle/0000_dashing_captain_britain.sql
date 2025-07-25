CREATE TABLE `artwork` (
	`artwork` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `bookmarks` (
	`id` text PRIMARY KEY NOT NULL,
	`media_id` text NOT NULL,
	`note` text NOT NULL,
	`time` integer NOT NULL,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `media` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`smart` integer,
	`local` integer,
	`media_type` integer NOT NULL,
	`rating` integer NOT NULL,
	`description` text NOT NULL,
	`metadata` text
);
--> statement-breakpoint
CREATE TABLE `media_artwork` (
	`artworkId` text NOT NULL,
	`media_id` text NOT NULL,
	FOREIGN KEY (`artworkId`) REFERENCES `artwork`(`artwork`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `media_tags` (
	`tag_id` text NOT NULL,
	`media_id` text NOT NULL,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`tag`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `parents` (
	`parent_id` text PRIMARY KEY NOT NULL,
	`media_id` text NOT NULL,
	`order` text,
	FOREIGN KEY (`parent_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`media_id`) REFERENCES `media`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `tags` (
	`tag` text PRIMARY KEY NOT NULL
);
