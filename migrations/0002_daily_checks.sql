CREATE TABLE `daily_checks` (
	`user_id` text NOT NULL,
	`date` text NOT NULL,
	`key` text NOT NULL,
	`done_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `date`, `key`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
