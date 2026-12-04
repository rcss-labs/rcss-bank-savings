package rewards

// icons are identifiers the web app maps to pictures.
var icons = []string{
	"sprout", "coins", "piggy-bank", "rocket", "flag", "target", "flame", "trophy",
	"star", "medal", "gem", "mountain", "calendar", "lock", "gift", "crown",
}

// Icons returns a copy of the built-in icon identifiers.
func Icons() []string { return append([]string(nil), icons...) }

// ValidIcon reports whether id is one of the built-in icons.
func ValidIcon(id string) bool {
	for _, icon := range icons {
		if icon == id {
			return true
		}
	}
	return false
}
